import test from 'node:test'
import assert from 'node:assert/strict'
import { translateIntent, assessQuote, assessSubstitution, reconcileReceipt, may_pay } from './platform-sim.mjs'
import { householdIntent, acpShapedQuote, ucpShapedOrder, approvedRecord } from './fixtures.mjs'

test('PLAT-01 hold excluded, duplicates merged, mandate unsigned', () => {
  const out = translateIntent(householdIntent)
  assert.equal(may_pay, false)
  assert.deepEqual(out.cartIntent.items.map((i) => [i.key, i.qty]), [['milk', 2], ['oat-bar', 1]])
  assert.equal(out.cartIntent.excludedHolds[0].key, 'olive-oil')
  assert.equal(out.openMandateDraft.signed, false)
  assert.deepEqual(out.openMandateDraft.constraints.mustAskKeys, ['oat-bar'])
})

test('PLAT-02 changed total, substitution and held item ask again', () => {
  const intent = translateIntent(householdIntent)
  const slip = assessQuote({ intent, quote: acpShapedQuote })
  assert.equal(slip.decision, 'ask_again')
  assert.equal(slip.readyForClosedMandate, false)
  assert.ok(slip.changes.some((c) => c.kind === 'total_changed'))
  assert.ok(slip.changes.some((c) => c.kind === 'held_item_included'))
  assert.equal(slip.silenceAuthorises, false)
})

test('PLAT-02 exact matching quote still needs owner approval', () => {
  const intent = translateIntent(householdIntent)
  const slip = assessQuote({ intent, quote: {
    retailer: 'fictional-grocer', slot: '2027-01-09T10:00',
    approvedTotalCents: 780, totalCents: 780,
    lines: [
      { key: 'milk', label: 'Milk 2L', qty: 2, unitCents: 240 },
      { key: 'oat-bar', label: 'Oat bars (usual)', qty: 1, unitCents: 300 },
    ],
  } })
  assert.equal(slip.decision, 'ready_for_owner_approval')
  assert.match(slip.slip, /approval is still needed/)
})

test('PLAT-02 tolerance covers total drift, never slot or retailer', () => {
  const intent = translateIntent({ ...householdIntent, totalToleranceCents: 50 })
  const base = { approvedTotalCents: 780, totalCents: 820, lines: [
    { key: 'milk', label: 'Milk 2L', qty: 2, unitCents: 240 },
    { key: 'oat-bar', label: 'Oat bars (usual)', qty: 1, unitCents: 300 },
  ] }
  assert.equal(assessQuote({ intent, quote: { ...base, retailer: 'fictional-grocer', slot: '2027-01-09T10:00' } }).decision, 'ready_for_owner_approval')
  assert.equal(assessQuote({ intent, quote: { ...base, retailer: 'other', slot: '2027-01-09T10:00' } }).decision, 'ask_again')
  assert.equal(assessQuote({ intent, quote: { ...base, retailer: 'fictional-grocer', slot: '2027-01-09T18:00' } }).decision, 'ask_again')
})

test('PLAT-03 pre-agreed low-stakes swap may auto-accept', () => {
  const out = assessSubstitution({
    approvedItem: { key: 'milk', label: 'Milk 2L', size: '2L', unitCents: 240, acceptableSubstitutes: ['milk-own-brand'] },
    proposed: { key: 'milk-own-brand', label: 'Own-brand milk 2L', size: '2L', unitCents: 235 },
  })
  assert.equal(out.autoAccept, true)
})

test('PLAT-03 diet, held, brand and price-rise swaps always ask', () => {
  for (const approvedItem of [
    { key: 'a', label: 'A', dietLinked: true, unitCents: 100, acceptableSubstitutes: ['b'] },
    { key: 'a', label: 'A', held: true, unitCents: 100, acceptableSubstitutes: ['b'] },
    { key: 'a', label: 'A', brandCritical: true, unitCents: 100, acceptableSubstitutes: ['b'] },
    { key: 'a', label: 'A', unitCents: 100, acceptableSubstitutes: ['b'] },
  ]) {
    const out = assessSubstitution({ approvedItem, proposed: { key: 'b', label: 'B', unitCents: 150 } })
    assert.equal(out.decision, 'ask_owner_grouped')
  }
})

test('PLAT-04 receipt groups substitution, money and discount issues', () => {
  const out = reconcileReceipt({ approved: approvedRecord, quoted: ucpShapedOrder, arrived: ucpShapedOrder })
  assert.ok(out.exception.issues.some((i) => i.kind === 'diet_substitution'))
  assert.ok(out.exception.issues.some((i) => i.kind === 'money'))
  assert.ok(out.exception.issues.some((i) => i.kind === 'discount_missing'))
  assert.equal(out.fullyCovered, false)
  assert.equal(out.learning, 'consent_only')
})

test('PLAT-04 unknown arrival is never fully covered', () => {
  const out = reconcileReceipt({ approved: approvedRecord })
  assert.equal(out.fullyCovered, false)
  assert.ok(out.unknown.includes('what actually arrived'))
})

test('PLAT-01 duplicate merge is protective and order-independent (Codex PR47)', () => {
  const ordinary = { key: 'oat-bar', label: 'Oat bars (usual)', qty: 1, maxUnitCents: 350, acceptableSubstitutes: ['oat-bar-new', 'oat-bar-alt'] }
  const protectedEntry = { key: 'oat-bar', label: 'Oat bars (usual)', qty: 2, dietLinked: true, maxUnitCents: 300, acceptableSubstitutes: ['oat-bar-new'] }
  for (const items of [[ordinary, protectedEntry], [protectedEntry, ordinary]]) {
    const out = translateIntent({ items })
    assert.equal(out.cartIntent.items.length, 1)
    const [item] = out.cartIntent.items
    assert.equal(item.qty, 3)
    assert.equal(item.mustAsk, true)
    assert.match(item.mustAskReason, /diet-linked/)
    assert.equal(item.maxUnitCents, 300)
    assert.deepEqual(item.acceptableSubstitutes, ['oat-bar-new'])
    assert.deepEqual(out.openMandateDraft.constraints.mustAskKeys, ['oat-bar'])
  }
})

test('PLAT-03 translated mustAsk item always asks before substitution (Codex PR47)', () => {
  const intent = translateIntent({
    items: [{ key: 'oat-bar', label: 'Oat bars (usual)', qty: 1, dietLinked: true, acceptableSubstitutes: ['oat-bar-new'] }],
  })
  const [approvedItem] = intent.cartIntent.items
  assert.equal(approvedItem.mustAsk, true)
  // No prices on either side: the pre-agreed swap must still not auto-accept.
  const out = assessSubstitution({
    approvedItem,
    proposed: { key: 'oat-bar-new', label: 'Oat bars (different recipe)' },
  })
  assert.equal(out.autoAccept, false)
  assert.equal(out.decision, 'ask_owner_grouped')
  assert.ok(out.reasons.some((r) => /diet-linked/.test(r)))
})

test('PLAT-04 unexpected delivered item is a grouped exception (Codex PR47)', () => {
  const arrived = {
    chargedCents: approvedRecord.totalCents,
    lines: [
      { key: 'milk', label: 'Milk 2L', qty: 2 },
      { key: 'oat-bar', label: 'Oat bars (usual)', qty: 1 },
      { key: 'chocolate', label: 'Chocolate', qty: 1 },
    ],
  }
  const out = reconcileReceipt({ approved: approvedRecord, quoted: arrived, arrived })
  assert.equal(out.fullyCovered, false)
  assert.ok(out.exception.issues.some((i) => i.kind === 'unexpected_item' && i.key === 'chocolate'))
})
