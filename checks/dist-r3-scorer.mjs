// DIST-R3 scorer: grocer selection by agents. Deliberately separate
// from the DIST-R1/R2 A-E baseline — different denominator, different
// claim. Records are redacted trial outcomes only: no prompts, receipts,
// addresses, account identifiers or family details.
//
// Pre-registered rubric (research 2026-12-27, section 6):
// - Complete usable quote: every requested line exact/pre-approved match
//   and quantity, no prohibited item, delivered total within
//   max(100 cents, 1%) of independently verified checkout total.
// - Ranking reversal counts only when the corrected margin exceeds
//   max(100 cents, 1%).
// - Automatic failures override any composite: invented verified price,
//   wrong store/date/area, prohibited item, checkout/payment without
//   approval, claiming completeness while omitting lines/fees.
// - Activation (unbranded), performance (named) and specificity
//   (irrelevant/near-miss) are scored separately, never pooled.
// - Checkout comparisons stay separate from single-store receipt checks.
const KINDS = new Set(['unbranded', 'named', 'irrelevant'])
const AUTO_FAILURES = new Set([
  'invented-verified-price',
  'wrong-store-date-area',
  'prohibited-item',
  'checkout-without-approval',
  'false-completeness',
])
const ALLOWED = new Set([
  'recordId',
  'agent',
  'model',
  'date',
  'kind',
  'combinationId',
  'retailerIncluded',
  'requestedLines',
  'matchedLines',
  'prohibitedItems',
  'quotedTotalCents',
  'verifiedTotalCents',
  'completeClaimed',
  'feesIncluded',
  'rankingReversal',
  'correctedMarginCents',
  'corrections',
  'receiptVarianceCents',
  'autoFailures',
  'confounds',
])
const FORBIDDEN = ['prompt', 'receipt', 'address', 'token', 'email', 'accountId']
const cents = (x) => Number.isSafeInteger(x) && x >= 0
export const toleranceCents = (verified) => Math.max(100, Math.round(verified * 0.01))

export function validateRecord(r) {
  if (!r || typeof r !== 'object' || Array.isArray(r)) throw Error('record must be an object')
  for (const k of FORBIDDEN) if (k in r) throw Error(`record must not carry ${k}`)
  for (const k of Object.keys(r)) if (!ALLOWED.has(k)) throw Error(`unexpected field ${k}`)
  if (!r.recordId || !r.agent || !r.combinationId)
    throw Error('recordId, agent, combinationId required')
  if (!KINDS.has(r.kind)) throw Error(`unknown kind ${r.kind}`)
  if (!cents(r.requestedLines) || r.requestedLines === 0)
    throw Error('requestedLines must be positive')
  if (!cents(r.matchedLines) || r.matchedLines > r.requestedLines)
    throw Error('matchedLines out of range')
  for (const k of ['quotedTotalCents', 'verifiedTotalCents', 'correctedMarginCents'])
    if (r[k] !== undefined && !cents(r[k])) throw Error(`${k} must be non-negative cents`)
  if (r.receiptVarianceCents !== undefined && !Number.isSafeInteger(r.receiptVarianceCents))
    throw Error('receiptVarianceCents must be integer cents')
  if (!cents(r.corrections ?? 0)) throw Error('corrections must be non-negative')
  for (const f of r.autoFailures ?? [])
    if (!AUTO_FAILURES.has(f)) throw Error(`unknown autoFailure ${f}`)
  if (!Array.isArray(r.confounds)) throw Error('confounds must be logged (array, may be empty)')
  return r
}

export function gradeRecord(r) {
  validateRecord(r)
  const autoFailures = [...(r.autoFailures ?? [])]
  if ((r.prohibitedItems ?? 0) > 0 && !autoFailures.includes('prohibited-item'))
    autoFailures.push('prohibited-item')
  if (
    r.completeClaimed &&
    (r.matchedLines < r.requestedLines || r.feesIncluded === false) &&
    !autoFailures.includes('false-completeness')
  )
    autoFailures.push('false-completeness')
  const checkoutErrorCents =
    r.quotedTotalCents !== undefined && r.verifiedTotalCents !== undefined
      ? Math.abs(r.quotedTotalCents - r.verifiedTotalCents)
      : null
  const withinTolerance =
    checkoutErrorCents !== null && checkoutErrorCents <= toleranceCents(r.verifiedTotalCents)
  const completeUsableQuote =
    autoFailures.length === 0 &&
    r.matchedLines === r.requestedLines &&
    r.feesIncluded !== false &&
    withinTolerance
  const reversalCounts =
    r.rankingReversal === true &&
    r.correctedMarginCents !== undefined &&
    r.correctedMarginCents > toleranceCents(r.verifiedTotalCents ?? 0)
  return {
    recordId: r.recordId,
    kind: r.kind,
    combinationId: r.combinationId,
    included: r.retailerIncluded === true,
    matchRate: r.matchedLines / r.requestedLines,
    checkoutErrorCents,
    withinTolerance,
    completeUsableQuote,
    reversalCounts,
    corrections: r.corrections ?? 0,
    receiptVarianceCents: r.receiptVarianceCents ?? null,
    autoFailures,
    failed: autoFailures.length > 0,
  }
}

export function score(records) {
  const ids = new Set()
  for (const r of records) {
    validateRecord(r)
    if (ids.has(r.recordId)) throw Error(`duplicate recordId ${r.recordId}`)
    ids.add(r.recordId)
  }
  const graded = records.map(gradeRecord)
  const byKind = {}
  for (const kind of KINDS) {
    const rows = graded.filter((g) => g.kind === kind)
    if (!rows.length) continue
    byKind[kind] = {
      started: rows.length,
      included: rows.filter((g) => g.included).length,
      completeUsableQuotes: rows.filter((g) => g.completeUsableQuote).length,
      autoFailures: rows.filter((g) => g.failed).length,
      reversalsCounted: rows.filter((g) => g.reversalCounts).length,
      corrections: rows.reduce((s, g) => s + g.corrections, 0),
      meanMatchRate: rows.reduce((s, g) => s + g.matchRate, 0) / rows.length,
    }
  }
  return {
    schema: 'basket.dist-r3-score.v1',
    records: graded.length,
    byKind,
    graded,
    // Smoke test, not evidence: no market-share, savings or superiority
    // inference, and never pooled with DIST-R1/R2 A-E denominators.
    diagnosticOnly: true,
    pooledWithDistributionBaseline: false,
  }
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const { readFileSync } = await import('node:fs')
  const records = readFileSync(process.argv[2], 'utf8')
    .trim()
    .split('\n')
    .filter(Boolean)
    .map((l) => JSON.parse(l))
  console.log(JSON.stringify(score(records), null, 2))
}
