import { spawnSync } from 'node:child_process'
import { readReceipt } from './ireland.mjs'

function run(command, args, input) {
  const result = spawnSync(command, args, {
    input,
    timeout: 20000,
    maxBuffer: 16 * 1024 * 1024,
    env: { PATH: process.env.PATH, LANG: 'C', OMP_THREAD_LIMIT: '1' },
  })
  if (result.status !== 0)
    throw Error(result.error?.code === 'ENOENT' ? 'missing_document_tool' : 'document_failed')
  return result.stdout
}
function ocr(bytes) {
  return run('tesseract', ['stdin', 'stdout', '-l', 'eng', '--psm', '6'], bytes).toString()
}
function extract(bytes) {
  if (!Buffer.isBuffer(bytes) || !bytes.length || bytes.length > 10 * 1024 * 1024)
    throw Error('invalid_size')
  if (bytes.subarray(0, 5).toString() === '%PDF-') {
    const info = run('pdfinfo', ['-'], bytes).toString()
    const pages = Number(info.match(/^Pages:\s+(\d+)/m)?.[1])
    if (!(pages >= 1 && pages <= 5)) throw Error('page_limit')
    const texts = []
    for (let i = 1; i <= pages; i++) {
      const page = ['-f', String(i), '-l', String(i)]
      let text = run('pdftotext', [...page, '-layout', '-', '-'], bytes).toString()
      if (!/\d[.,]\d\d\b/.test(text)) {
        text = ocr(
          run('pdftoppm', [...page, '-singlefile', '-scale-to', '2200', '-png', '-'], bytes),
        )
      }
      texts.push(text)
    }
    return { source: 'pdf', text: texts.join('\n') }
  }
  const magic = bytes.subarray(0, 8).toString('hex')
  if (magic === '89504e470d0a1a0a' || magic.startsWith('ffd8ff'))
    return { source: 'image', text: ocr(bytes) }
  if (bytes.includes(0)) throw Error('unsupported_format')
  return { source: 'text', text: new TextDecoder('utf8', { fatal: true }).decode(bytes) }
}

// No free-form receipt text is returned. Row numbers refer to the extracted lines.
export function capture(bytes) {
  const { source, text } = extract(bytes)
  if (text.length > 200000) throw Error('oversize_text')
  const rows = [],
    unparsed = []
  const totals = { paid: null, fees: null, discount: null }
  const issues = new Set()
  const lines = text.split(/\r?\n/)
  for (const [i, raw] of lines.entries()) {
    const line = raw.trim()
    if (!line) continue
    if (
      /\b(estimate|estimated|guide price|order confirmation|refund|return|subtotal only)\b/i.test(
        line,
      )
    )
      issues.add('not_final')
    const match = /^(.{1,160}?)\s+(-?)\s*(?:EUR\s*|€\s*)?(\d{1,6})[.,](\d\d)$/i.exec(line)
    if (!match) {
      unparsed.push(i + 1)
      continue
    }
    const [, label, negative, major, minor] = match
    const cents = Number(major) * 100 + Number(minor)
    const field = /^(?:total(?: paid| due)?|paid|grand total)$/i.test(label)
      ? 'paid'
      : /^(?:delivery|service|collection)(?: charge| fee)?$/i.test(label)
        ? 'fees'
        : /^(?:discount|voucher|savings)$/i.test(label)
          ? 'discount'
          : null
    if (negative && field !== 'discount') issues.add('negative_line')
    if (field) {
      if (totals[field] !== null) issues.add('duplicate_summary')
      totals[field] = cents
    } else {
      const qty = Number(label.match(/^(\d{1,3})\s*[x×]\s+/i)?.[1] || 1)
      rows.push({ row: i + 1, qty, lineTotal: cents })
    }
  }
  if (!rows.length || rows.length > 200 || totals.paid === null)
    issues.add('missing_or_excess_rows')
  const goods = rows.reduce((a, b) => a + b.lineTotal, 0)
  if (goods + (totals.fees ?? 0) - (totals.discount ?? 0) !== totals.paid) issues.add('unbalanced')
  return {
    source,
    status: issues.size ? 'blocked' : 'needs_review',
    rows,
    unparsed,
    ...totals,
    issues: [...issues],
    may_pay: false,
  }
}

// Host supplies the original bytes again plus an independently reviewed transcription.
export function confirmReceipt(bytes, review) {
  const draft = capture(bytes)
  if (
    draft.status !== 'needs_review' ||
    review?.confirmedFinal !== true ||
    review.currency !== 'EUR' ||
    !['actual', 'sample'].includes(review.mode) ||
    !Array.isArray(review.items) ||
    review.items.length !== draft.rows.length ||
    !Array.isArray(review.ignoredRows) ||
    JSON.stringify(review.ignoredRows) !== JSON.stringify(draft.unparsed) ||
    review.fees !== (draft.fees ?? 0) ||
    review.discount !== (draft.discount ?? 0) ||
    review.paid !== draft.paid
  )
    throw Error('review_required')
  const fields = [
    'final-v1',
    review.mode,
    review.store,
    review.date,
    'EUR',
    review.method,
    review.zone,
    review.household,
  ]
  const rows = [
    fields,
    ...draft.rows.map(({ row, qty, lineTotal }, i) => {
      const item = review.items[i]
      if (item?.row !== row || item.qty !== qty || item.lineTotal !== lineTotal)
        throw Error('review_mismatch')
      return ['item', item.native, item.pack, String(qty), String(lineTotal)]
    }),
    ['paid', String(review.fees), String(review.discount), String(review.paid)],
  ]
  if (rows.flat().some((x) => typeof x !== 'string' || /[\r\n\t]/.test(x)))
    throw Error('invalid_review')
  const tsv = rows.map((r) => r.join('\t')).join('\n') + '\n'
  readReceipt(tsv)
  return tsv
}
