import test from 'node:test'
import assert from 'node:assert/strict'
import { capture, confirmReceipt } from '@bradfer/basket-agent/capture'
const bytes = Buffer.from(
  'private@example.com\n2 x Milk €4.70\nBread 2,70\nDelivery fee 3.00\nDiscount -1.00\nTotal paid 9.40',
)
const review = {
  mode: 'sample',
  confirmedFinal: true,
  store: 'tesco-ie',
  currency: 'EUR',
  date: '2026-01-01T00:00:00.000Z',
  zone: 'region',
  household: 'alias',
  method: 'delivery',
  ignoredRows: [1],
  fees: 300,
  discount: 100,
  paid: 940,
  items: [
    { row: 2, native: 'a', pack: '2L', qty: 2, lineTotal: 470 },
    { row: 3, native: 'b', pack: '400g', qty: 1, lineTotal: 270 },
  ],
}
test('private text requires independent review', () => {
  const draft = capture(bytes)
  assert.equal(draft.status, 'needs_review')
  assert.doesNotMatch(JSON.stringify(draft), /private|Milk|Bread/)
  assert.match(confirmReceipt(bytes, review), /paid\t300\t100\t940/)
})
for (const [field, value] of Object.entries({
  confirmedFinal: false,
  currency: 'GBP',
  fees: 0,
  ignoredRows: [],
  items: [],
  zone: 'x\ny',
})) {
  test('reject incomplete review ' + field, () =>
    assert.throws(() => confirmReceipt(bytes, { ...review, [field]: value })),
  )
}
for (const s of ['Guide price', 'Refund', 'Paid 9.40', 'Milk 1.00', 'Credit -0.00']) {
  test('block ' + s, () =>
    assert.equal(capture(Buffer.concat([bytes, Buffer.from('\n' + s)])).status, 'blocked'),
  )
}
test('reject non-document input', () => assert.throws(() => capture(Buffer.from([0]))))
