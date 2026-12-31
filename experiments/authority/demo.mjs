import { createAuthority } from './authority.mjs'

const x = createAuthority({
  members: [
    { id: 'a', name: 'A', approveHigh: true, agentId: 'agent-a' },
    { id: 'b', name: 'B' },
  ],
})
console.log('routine in bounds:', x.approve({ by: 'b', change: { withinAgreedBounds: true, amountCents: 400 } }))
x.proposeRule({ by: 'b', proposalId: 'p1', change: { kind: 'budget-limit' } })
console.log('B proposed a budget rule; A enacts:', x.enactRule({ by: 'a', proposalId: 'p1' }))
console.log(
  'conflict:',
  x.openConflict({ conflictId: 'c1', itemId: 'milk', claims: [{ by: 'a' }, { by: 'b' }] }).handback,
)
console.log('effort without consent:', x.recordEffort({ memberId: 'b', minutes: 5 }))
console.log('untyped counts:', x.untypedMessage({ by: 'b', text: 'good cheese if on offer' }).counts)
