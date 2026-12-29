import test from 'node:test'
import assert from 'node:assert/strict'
import { sample } from '../examples/receipt.mjs'
import { readReceipt } from '@bradfer/basket-agent/ireland'
const now = 1700000000000
const { receipt } = sample(now)
test('reconcile a final receipt including charges with Windows line endings', () => {
  const r = readReceipt(receipt.replaceAll('\n', '\r\n'), now)
  assert.equal(r.lines.length, 16)
  assert.equal(r.paid, 5709)
  assert.equal(r.goods + r.fees - r.discount, r.paid)
  assert.equal(r.simulation, true)
})
for (const [name, change] of Object.entries({
  guide: (r) => r.replace('final-v1', 'guide'),
  extra: (r) => r + 'secret@example.org\n',
  future: (r) =>
    r.replace(new Date(now - 7 * 86400000).toISOString(), new Date(now + 1).toISOString()),
  currency: (r) => r.replace('EUR', 'USD'),
  duplicate: (r) => r.replace('sample-1-1\t', 'sample-1-0\t'),
  decimal: (r) => r.replace('5709', '57.09'),
  mismatch: (r) => r.replace('5709', '5708'),
  missing: (r) => r.split('\n').slice(0, -2).join('\n'),
  formula: (r) => r.replace('sample-1-0', '=test'),
  size: (r) => r.repeat(500),
  quantity: (r) => r.replace('2000 ml\t2', '2000 ml\t0'),
}))
  test('reject receipt ' + name, () =>
    assert.throws(() => readReceipt(change(receipt), now), /^Error: (invalid_|unreconciled_)/),
  )
import { compareReceipt } from '@bradfer/basket-agent/ireland'
function trial(edit = () => {}) {
  const x = sample(now)
  edit(x.batch, x)
  return compareReceipt(x.receipt, x.batch, now)
}
test('customer paid and current baseline are distinct, fees change only one comparison', () => {
  const r = trial((b) => {
    b.feeds[1].fees += 100
    b.feeds[1].checkout += 100
  })
  assert.equal(r.historicalDifference, 329)
  assert.equal(r.switchingEstimate, 429)
  assert.deepEqual(r.breakdown, { goods: -121, fees: -50, discount: 500 })
  assert.equal(r.realisedSavings, null)
  assert.equal(r.may_pay, false)
  assert.doesNotMatch(JSON.stringify(r), /sample-|fixture|milk|zone-1/)
})
test('negative changes remain negative and a cheaper current usual store yields zero', () => {
  const r = trial((b) => {
    b.feeds[0].discountVerified = false
    b.feeds[1].fees += 100
    b.feeds[1].checkout += 100
  })
  assert.equal(r.historicalDifference, -100)
  assert.equal(r.switchingEstimate, 0)
})
test('a missing current baseline cannot yield a switching claim', () => {
  const r = trial((b) => b.feeds.splice(1, 1))
  assert.equal(r.switchingEstimate, null)
  assert.equal(r.reason, 'missing_current_baseline')
  assert.equal(r.eligibleStores, 2)
})
test('only the prior store is eligible', () => {
  const r = trial((b) => (b.feeds = [b.feeds[1]]))
  assert.equal(r.reason, 'no_competing_checkout')
  assert.equal(r.switchingEstimate, null)
})
test('consented replacements still fail strict savings comparison', () => {
  const r = trial((b) => {
    b.catalogue[0].sku = 'alt'
    b.policy.items[0].alternatives = [{ sku: 'alt', maxUnit: 300 }]
  })
  assert.equal(r.audit[0].reason, 'substitution')
  assert.equal(r.quoted, 5709)
})
for (const [name, edit] of Object.entries({
  guide: (b) => b.feeds.forEach((f) => (f.evidence = 'guide')),
  unspecified: (b) => b.feeds.forEach((f) => delete f.evidence),
  expired: (b) => b.feeds.forEach((f) => (f.expires = now)),
  qty: (b) => b.policy.items[0].qty++,
  product: (b) => b.policy.items.pop(),
  pack: (b) => (b.policy.items[0].pack = '1L'),
  claims: (b) => (b.policy.items[0].requires = ['unknown']),
  blankMapping: (b) => (b.catalogue = b.catalogue.filter((x) => x.native !== 'sample-1-0')),
  duplicate: (b) => {
    const row = b.catalogue[17]
    row.id = row.sku = 'whole-milk'
  },
  laterReceipt: (b, x) => {
    x.receipt = x.receipt.replace(
      new Date(now - 7 * 86400000).toISOString(),
      new Date(now).toISOString(),
    )
    b.feeds.forEach((f) => f.at--)
  },
}))
  test('withhold both numbers on ' + name, () => {
    const r = trial(edit)
    assert.equal(r.status, 'withheld')
    assert.equal(r.historicalDifference, null)
    assert.equal(r.switchingEstimate, null)
    assert.equal(r.realisedSavings, null)
  })
for (const field of ['method', 'destination', 'household', 'simulation'])
  test('block cross-context ' + field, () => {
    assert.throws(
      () =>
        trial((b) => {
          if (field === 'simulation') b.simulation = false
          else b.policy[field] = 'other'
        }),
      /receipt_context_mismatch/,
    )
  })
import { readFileSync } from 'node:fs'
test('publication of a product page never establishes a verified catalogue match', () => {
  const candidates = JSON.parse(
    readFileSync(new URL('../examples/catalogue-candidates.json', import.meta.url)),
  )
  assert.equal(candidates.length, 3)
  for (const c of candidates) {
    assert.equal(c.verified, false)
    assert.throws(() => trial((b) => b.catalogue.push(c)), /unverified_mapping/)
  }
})
test('actual receipt needs matching actual feed mode and never claims realised savings', () => {
  // Synthetic inputs exercise the actual-mode branch only.
  const result = trial((b, x) => {
    x.receipt = x.receipt.replace('sample', 'actual')
    b.simulation = false
    for (const feed of b.feeds) feed.simulation = false
  })
  assert.equal(result.simulation, false)
  assert.equal(result.realisedSavings, null)
})
test('1,000 fee and evidence combinations reconcile with an independent minimum', () => {
  let withheld = 0
  for (let i = 0; i < 1000; i++) {
    const x = sample(now)
    for (const [j, q] of x.batch.feeds.entries()) {
      const delta = (i * (37 + 2 * j)) % 950
      q.fees += delta
      q.checkout += delta
      if (i % 7 === j) q.evidence = 'guide'
    }
    const result = compareReceipt(x.receipt, x.batch, now)
    const candidates = x.batch.feeds.filter((q) => q.evidence === 'checkout' && q.checkout <= 7000)
    const selected = Math.min(...candidates.map((q) => q.checkout))
    const prior = candidates.find((q) => q.store === 'dunnes-ie')
    const expected = prior && candidates.length > 1 ? prior.checkout - selected : null
    assert.equal(result.switchingEstimate, expected)
    if (expected === null) withheld++
    assert.equal(result.realisedSavings, null)
    assert.equal(result.historicalDifference, 5709 - selected)
    assert.equal(
      Object.values(result.breakdown).reduce((a, b) => a + b),
      5709 - selected,
    )
  }
  assert.equal(withheld, 143)
})
