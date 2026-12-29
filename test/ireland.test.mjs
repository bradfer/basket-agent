import test from 'node:test'
import assert from 'node:assert/strict'
import { fixture } from '../examples/ireland.mjs'
import { importIreland } from '@bradfer/basket-agent/ireland'
const now = 1700000000000
test('three synthetic feeds reconcile checkout, kg and L prices without side effects', () => {
  const data = fixture(now),
    before = structuredClone(data)
  const { plan, prices, audit } = importIreland(data, now)
  assert.deepEqual(data, before)
  assert.deepEqual(
    plan.quotes.map((q) => q.total),
    [5380, 5709, 6020],
  )
  assert.equal(plan.remaining, 1620)
  assert.equal(plan.matched, 16)
  assert.deepEqual(prices[0].units[0], { id: 'whole-milk', per: 'L', cents: 113 })
  assert.deepEqual(prices[0].units[1], { id: 'white-bread', per: 'kg', cents: 175 })
  assert.equal(plan.may_pay, false)
  assert.ok(plan.recommendation.store.startsWith('Simulation'))
  assert.deepEqual(Object.keys(audit[0]).sort(), [
    'checkedAt',
    'decision',
    'revision',
    'simulation',
    'store',
  ])
})
for (const [reason, edit] of [
  ['unknown_product', (f) => (f.lines[0].native = 'missing')],
  ['pack_mismatch', (f) => (f.lines[0].pack = '2kg')],
  ['pack_mismatch', (f) => (f.lines[0].pack = '2 x 1L')],
  ['invalid_price', (f) => (f.lines[0].unit = 225.1)],
  ['unverified_source', (f) => delete f.verified],
  ['check_item', (f) => delete f.lines[0].stock],
  ['incomplete', (f) => f.lines.pop()],
  ['wrong_context', (f) => (f.slot = 'other')],
  ['unverified_terms', (f) => (f.discountVerified = false)],
  ['expired_or_invalid_time', (f) => (f.expires = now)],
  ['checkout_mismatch', (f) => f.checkout++],
  ['incomplete_or_duplicate', (f) => (f.lines[1] = f.lines[0])],
])
  test('exclude one feed and re-rank: ' + reason + ' ' + edit.toString(), () => {
    const data = fixture(now)
    edit(data.feeds[0])
    const { audit, quotes, plan, prices } = importIreland(data, now)
    assert.equal(audit[0].reason, reason)
    assert.equal(quotes.length, 2)
    assert.equal(prices.length, 2)
    assert.equal(plan.recommendation.total, 5709)
    assert.equal(plan.may_pay, false)
  })
for (const [reason, edit] of [
  ['unverified_mapping', (d) => (d.catalogue[0].verified = false)],
  ['ambiguous_mapping', (d) => d.catalogue.push(d.catalogue[0])],
  ['invalid_source', (d) => (d.feeds[1].simulation = false)],
  ['invalid_source', (d) => (d.feeds[0].store = 'unsupported')],
  ['duplicate_source', (d) => (d.feeds[1].quoteId = d.feeds[0].quoteId)],
  ['invalid_input', (d) => (d.policy.currency = 'USD')],
])
  test('reject ' + reason + ' ' + edit.toString(), () => {
    const data = fixture(now)
    edit(data)
    assert.throws(() => importIreland(data, now), { message: reason })
  })
test('no verified stock or attributes means no recommendation or product details in audit', () => {
  const data = fixture(now)
  data.policy.items[0].requires = ['verified-attribute']
  const r = importIreland(data, now)
  assert.equal(r.plan.status, 'blocked')
  assert.equal(r.plan.recommendation, undefined)
  assert.ok(r.audit.every((e) => e.reason === 'check_item'))
  assert.doesNotMatch(JSON.stringify(r.audit), /milk|fixture|quoteId|sample|zone/)
})
test('alternative needs explicit sku and price consent', () => {
  const d = fixture(now)
  d.catalogue[0].sku = 'other'
  assert.equal(importIreland(d, now).audit[0].reason, 'needs_swap_consent')
  d.policy.items[0].alternatives = [{ sku: 'other', maxUnit: 225 }]
  assert.equal(importIreland(d, now).plan.quotes[0].swaps.length, 1)
})
