// This file runs from an isolated installation directory, not the source tree.
import assert from 'node:assert/strict'
import { auditedHousehold, compareCart } from '@bradfer/basket-agent'
import { importIreland } from '@bradfer/basket-agent/ireland'
import { fixture } from './node_modules/@bradfer/basket-agent/examples/ireland.mjs'
const now = Date.now()
const { policy } = fixture(now)
const journal = []
const room = auditedHousehold(
  policy,
  { a: 'contributor', b: 'contributor', owner: 'owner' },
  {
    runId: 'test-0001',
    append: (event) => {
      journal.push(event)
      return true
    },
  },
)
for (const [index, actor] of ['a', 'b'].entries()) {
  const request = {
    type: 'request',
    key: 'milk',
    revision: index + 1,
    item: { id: 'whole-milk', pack: '2L', qty: 1 },
  }
  room.dispatch(actor, request, now)
  assert.equal(room.dispatch(actor, request, now).replayed, true)
}
assert.equal(room.read().requests.length, 2)
const resolve = { type: 'resolve', key: 'total', revision: 3, items: policy.items }
assert.throws(() => room.dispatch('a', resolve, now), /owner_only/)
room.dispatch('owner', resolve, now)
const active = room.read().policy
const stale = { ...fixture(now), policy: active }
assert.equal(importIreland(stale, now).plan.status, 'blocked')
// A new synthetic capture, bound to the revised list.
const data = fixture(now + 1000)
data.policy = active
for (const feed of data.feeds) feed.revision = active.revision
const { plan, quotes, audit } = importIreland(data, now + 1000)
assert.equal(audit.length, 3)
assert.equal(plan.status, 'owner_review')
const cart = plan.recommendation
assert.equal(cart.total, 5380)
const approve = { type: 'approve', key: 'approve', revision: 4, quotes, cart }
assert.throws(() => room.dispatch('b', approve, now + 1000), /owner_only/)
room.dispatch('owner', approve, now + 1000)
const changed = { ...cart, total: cart.total + 1 }
assert.equal(compareCart({ policy: active, quotes, cart: changed }).status, 'stop_and_requote')
assert.deepEqual(room.consume(changed, now + 1000), { matched: false, may_pay: false })
assert.deepEqual(room.consume(cart, now + 1000), { matched: false, may_pay: false })
console.log(
  'PASS: two contributors, retries, owner resolution, stale rejection, synthetic Irish quotes, changed cart and replay blocked',
)
assert.deepEqual(
  journal.map((e) => e.outcome),
  [
    'accepted',
    'retry',
    'accepted',
    'retry',
    'denied',
    'accepted',
    'denied',
    'accepted',
    'stopped',
    'stopped',
  ],
)
assert.equal(journal.at(-1).sequence, 10)
console.log('PASS: 10 ordered audit events including retries, denied approval and stopped handoffs')
