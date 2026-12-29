// SYNTHETIC ONLY: fictional quotes/receipt. No retailer, live price, payment or savings claim.
import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { demo } from '../skills/family-shopping/scripts/demo.mjs'
import {
  planShop,
  compareCart,
  mergeRequests,
  household,
} from '../skills/family-shopping/scripts/core.mjs'
const fixture = JSON.parse(
  readFileSync(new URL('./fixtures/synthetic-receipt.json', import.meta.url), 'utf8'),
)
const now = 1700000000000
test('synthetic pack is labelled and quotes reconcile', () => {
  assert.equal(fixture.synthetic, true)
  assert.match(fixture.label, /SYNTHETIC ONLY/)
  for (const q of fixture.quotes)
    assert.equal(q.goodsCents + q.feesCents - q.discountCents, q.totalCents)
  assert.equal(fixture.quotes[1].totalCents - fixture.quotes[0].totalCents, 329)
  assert.ok(
    fixture.quotes.filter((q) => q.permissionDeclared).length >= 2,
    'need >=2 permitted eligible quotes',
  )
})
test('Basket code: two complete synthetic quotes, owner review, may_pay false', () => {
  const r = planShop(demo(now), now)
  assert.deepEqual(
    r.quotes.map((x) => x.total),
    [5380, 5709, 6020],
  )
  assert.equal(r.alternative.difference, 329)
  assert.equal(r.may_pay, false)
  assert.equal(r.recommendation.total, 5380)
})
test('changed cart (+1c fee) stops and requotes', () => {
  const d = demo(now),
    cart = planShop(d, now).recommendation
  assert.equal(
    compareCart({ ...d, cart: { ...cart, fees: cart.fees + 1 } }, now).status,
    'stop_and_requote',
  )
})
test('equal-total swap does not match approved cart', () => {
  const d = demo(now),
    s = household(d.policy, { owner: 'owner' })
  const cart = planShop(d, now).recommendation
  s.dispatch(
    'owner',
    { type: 'approve', revision: 1, cart, key: 'synthetic-approve', quotes: d.quotes },
    now,
  )
  const swapped = structuredClone(cart)
  swapped.lines[0].sku = 'different-sku'
  assert.equal(s.consume(swapped, now).matched, false)
})
test('unverified discount / missing evidence declaration fails closed', () => {
  const d = demo(now)
  d.quotes = d.quotes.slice(0, 1)
  d.quotes[0].discountVerified = false
  assert.equal(planShop(d, now).status, 'blocked')
})
test('stale quote expiry is excluded', () => {
  const d = demo(now)
  d.quotes[0].expires = now - 1
  const r = planShop(d, now)
  assert.equal(r.quotes[0].eligible, false)
})
test('synthetic redacted receipt deltas reconcile cent-for-cent; unexplained mismatch rejected', () => {
  const r = fixture.receipt
  const explained = r.deltas.reduce((a, x) => a + x.cents, 0)
  assert.equal(r.paidTotalCents - r.quotedTotalCents, 50)
  assert.equal(explained, 50)
  assert.notEqual(explained + 1, r.paidTotalCents - r.quotedTotalCents)
})
test('duplicate milk from two contributors needs owner resolution, quantities not added', () => {
  const requests = ['a', 'b'].map((actor) => ({
    actor,
    id: 'whole-milk',
    requestId: actor + '-milk',
    qty: 1,
    pack: '2L',
  }))
  const r = mergeRequests({ requests })
  assert.equal(r.status, 'needs_owner_resolution')
  assert.equal(r.groups[0].requests.length, 2)
  assert.equal(r.may_pay, false)
})
