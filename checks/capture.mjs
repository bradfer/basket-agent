import { execFileSync } from 'node:child_process'
import assert from 'node:assert/strict'
import { fileURLToPath } from 'node:url'
import { confirmReceipt } from '@bradfer/basket-agent/capture'
import { readReceipt } from '@bradfer/basket-agent/ireland'
const bin = fileURLToPath(new URL('./node_modules/.bin/basket-capture', import.meta.url))
// Generate synthetic documents in memory only.
const lines = ['Milk 4.70', 'Bread 2.70', 'Total 7.40']
const stream =
  'BT /F1 24 Tf 30 230 Td 42 TL ' + lines.map((s) => '(' + s + ') Tj T*').join(' ') + ' ET'
const objects = [
  '<< /Type /Catalog /Pages 2 0 R >>',
  '<< /Type /Pages /Count 1 /Kids [3 0 R] >>',
  '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 400 300] /Resources << /Font << /F1 4 0 R >> >> /Contents 5 0 R >>',
  '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>',
  '<< /Length ' + stream.length + ' >>\nstream\n' + stream + '\nendstream',
]
let pdf = '%PDF-1.4\n',
  xref = 'xref\n0 6\n0000000000 65535 f \n'
objects.forEach((obj, i) => {
  xref += String(pdf.length).padStart(10, '0') + ' 00000 n \n'
  pdf += i + 1 + ' 0 obj\n' + obj + '\nendobj\n'
})
pdf += xref + 'trailer\n<< /Root 1 0 R /Size 6 >>\nstartxref\n' + pdf.length + '\n%%EOF\n'
const render = (type) =>
  execFileSync('pdftoppm', ['-singlefile', '-r', '200', '-' + type, '-'], { input: pdf })
for (const input of [
  Buffer.from(lines.join('\n')),
  Buffer.from(pdf),
  render('png'),
  render('jpeg'),
]) {
  const d = JSON.parse(execFileSync(bin, [], { input }))
  assert.equal(d.status, 'needs_review')
  assert.deepEqual(
    d.rows.map((x) => x.lineTotal),
    [470, 270],
  )
  const receipt = confirmReceipt(input, {
    confirmedFinal: true,
    mode: 'sample',
    currency: 'EUR',
    store: 'tesco-ie',
    date: '2026-01-01T00:00:00.000Z',
    zone: 'zone',
    household: 'sample',
    method: 'delivery',
    ignoredRows: [],
    items: d.rows.map((row, i) => ({ ...row, native: 'sku' + i, pack: i ? '400g' : '2L' })),
    fees: 0,
    discount: 0,
    paid: 740,
  })
  assert.equal(readReceipt(receipt).paid, 740)
}
console.log('PASS: text, PDF, PNG and JPEG capture through review to reconciled receipt')
