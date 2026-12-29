import { household, planShop } from '../skills/family-shopping/scripts/core.mjs'
import { demo } from '../skills/family-shopping/scripts/demo.mjs'
const { policy, quotes } = demo()
const session = household(policy, {
  assistantA: 'contributor',
  assistantB: 'contributor',
  human: 'owner',
})
// The host authenticates each caller. Never accept actor IDs from a model.
for (const [index, actor] of ['assistantA', 'assistantB'].entries()) {
  session.dispatch(actor, {
    type: 'request',
    key: 'milk',
    revision: index + 1,
    item: { id: 'whole-milk', pack: '2L', qty: 1 },
  })
}
console.log('Both requests retained', session.read().requests)
// Scripted human decisions for this fixture only. The owner confirms two packs TOTAL.
session.dispatch('human', { type: 'resolve', revision: 3, key: 'confirm', items: policy.items })
const revised = session.read().policy
// Stand-in for fetching new retailer evidence.
const fresh = quotes.map((q) => ({ ...q, revision: revised.revision }))
const cart = planShop({ policy: revised, quotes: fresh }).recommendation
session.dispatch('human', { type: 'approve', key: 'review', revision: 4, quotes: fresh, cart })
console.log('Matching simulated handoff', session.consume(cart))
console.log('Replay rejected', session.consume(cart))
