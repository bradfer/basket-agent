// Offline, installed host integration. All identities and checkout evidence are synthetic.
import assert from 'node:assert/strict'
import { reviewStock, household, planShop } from '@bradfer/basket-agent'
import { demo } from './node_modules/@bradfer/basket-agent/skills/family-shopping/scripts/demo.mjs'

const now = Date.now()
const { policy, quotes } = demo(now)
const members = { person: 'owner' }
const room = household(policy, members)
const base = {
  household: policy.household,
  revision: policy.revision,
  actor: 'person',
  at: now,
  id: 'whole-milk',
}
const events = [{ ...base, type: 'confirm', key: 'count', qty: 2, pack: '2L' }]
const input = { policy, members, replaceable: ['whole-milk'], events, maxAgeMs: 3600000 }
assert.equal(reviewStock(input, now).decisions[0].action, 'suggest_skip')
events.push({ ...base, type: 'skip', key: 'decision', basedOn: 'count' })
const draft = reviewStock(input, now)
assert.equal(draft.items.length, 15)
assert.equal(room.read().policy.items.length, 16)
room.dispatch('person', { type: 'resolve', key: 'apply', revision: 1, items: draft.items }, now)
const revised = room.read().policy
assert.equal(planShop({ policy: revised, quotes }, now).status, 'blocked')
assert.throws(() => reviewStock({ ...input, policy: revised }, now), /stock_context/)
// Simulate a new response from each shop, including a new quote ID and recalculated checkout.
const fresh = quotes.map((q) => {
  const lines = q.lines.filter((l) => l.id !== 'whole-milk')
  const goods = lines.reduce((sum, l) => sum + l.qty * l.unit, 0)
  return {
    ...q,
    quoteId: q.quoteId + '-new',
    revision: revised.revision,
    lines,
    checkout: goods + q.fees - q.discount,
  }
})
const plan = planShop({ policy: revised, quotes: fresh }, now)
assert.equal(plan.status, 'owner_review')
assert.equal(plan.recommendation.total, 4930)
assert.equal(plan.may_pay, false)
assert.equal(room.read().approval, null)
console.log(
  'PASS: installed stock review, explicit skip, stale quotes blocked, 15-item fresh plan needs owner',
)
