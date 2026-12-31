import { test } from 'node:test'
import assert from 'node:assert/strict'
import { createAuthority, classifyStakes } from './authority.mjs'

const mk = () =>
  createAuthority({
    members: [
      { id: 'a', name: 'A', approveHigh: true, agentId: 'agent-a' },
      { id: 'b', name: 'B' }, // second human, no agent, equal by default
    ],
  })

test('routine within bounds needs no named approver; unknown escalates', () => {
  const x = mk()
  assert.equal(classifyStakes({ withinAgreedBounds: true, amountCents: 0 }), 'routine')
  assert.equal(x.approvalRequirement({ withinAgreedBounds: true, amountCents: 500 }).namedApproverRequired, false)
  assert.equal(classifyStakes({ kind: 'mystery' }), 'high')
  assert.equal(classifyStakes({ touchesProtected: true }), 'protected')
})

test('high stakes need named approver; non-approver refused', () => {
  const x = mk()
  assert.throws(() => x.approve({ by: 'b', change: { kind: 'budget-limit' } }), /approver_required/)
  assert.equal(x.approve({ by: 'a', change: { kind: 'budget-limit' } }).ok, true)
})

test('delegation works, expires, and never covers protected', () => {
  const x = mk()
  x.delegate({ from: 'a', to: 'b', stakes: 'high', expiresAt: 100 })
  assert.equal(x.approve({ by: 'b', change: { kind: 'dietary-rule' }, at: 50 }).ok, true)
  assert.throws(() => x.approve({ by: 'b', change: { kind: 'dietary-rule' }, at: 150 }), /approver_required/)
  assert.throws(
    () => x.approve({ by: 'b', change: { kind: 'protected-rule' }, at: 50 }),
    /protected_not_delegable|approver_required/,
  )
  assert.throws(() => x.delegate({ from: 'a', to: 'b', stakes: 'protected' }), /protected_not_delegable/)
})

test('revoked delegation approves nothing', () => {
  const x = mk()
  x.delegate({ from: 'a', to: 'b' })
  x.revokeDelegation({ from: 'a', to: 'b' })
  assert.throws(() => x.approve({ by: 'b', change: { kind: 'identity-change' } }), /approver_required/)
})

test('one person approving everything surfaces as transfer, not compliance', () => {
  const x = mk()
  for (let i = 0; i < 6; i += 1) x.approve({ by: 'a', change: { kind: 'budget-limit' }, at: i })
  const load = x.approverLoad()
  assert.equal(load.concentrated, true)
  assert.equal(load.transferFlag.memberId, 'a')
})

test('any human may propose rules; enactment is stakes-gated and revision-bound', () => {
  const x = mk()
  const p = x.proposeRule({ by: 'b', proposalId: 'p1', change: { kind: 'who-may-propose' } })
  assert.equal(p.stakes, 'high')
  assert.throws(() => x.enactRule({ by: 'b', proposalId: 'p1' }), /approver_required/)
  assert.equal(x.enactRule({ by: 'a', proposalId: 'p1' }).rulesRevision, 2)
  x.proposeRule({ by: 'b', proposalId: 'p2', change: { withinAgreedBounds: true } })
  assert.equal(x.enactRule({ by: 'b', proposalId: 'p2' }).ok, true) // routine: proposer enacts
})

test('stale rule proposal cannot enact after revision moves', () => {
  const x = mk()
  x.proposeRule({ by: 'b', proposalId: 'p1', change: { withinAgreedBounds: true } })
  x.proposeRule({ by: 'a', proposalId: 'p2', change: { withinAgreedBounds: true } })
  x.enactRule({ by: 'a', proposalId: 'p2' })
  assert.throws(() => x.enactRule({ by: 'b', proposalId: 'p1' }), /stale_revision/)
})

test('context change re-opens founding rules', () => {
  const x = mk()
  assert.match(x.contextChange('new-child').action, /re-open/)
  assert.throws(() => x.contextChange('nope'), /trigger_invalid/)
})

test('claim conflict freezes item, rest proceeds, both claims preserved', () => {
  const x = mk()
  const c = x.openConflict({
    conflictId: 'c1',
    itemId: 'milk',
    claims: [{ by: 'a' }, { by: 'b' }],
    declaredDefault: 'not-buy',
  })
  assert.equal(c.contestedItem, 'frozen')
  assert.equal(c.restOfBasket, 'proceeds')
  assert.equal(c.claims.length, 2)
  assert.equal(x.resolveConflict({ conflictId: 'c1', by: 'b', outcome: 'one each week' }).status, 'resolved-by-conversation')
})

test('birthday deadline default is declarable; expiry never auto-resolves', () => {
  const x = mk()
  x.openConflict({
    conflictId: 'c1',
    itemId: 'cake',
    claims: [{ by: 'a' }, { by: 'b' }],
    declaredDefault: 'buy-deadline',
    expiresAt: 10,
  })
  const r = x.expireConflicts(20)
  assert.deepEqual(r.expired, ['c1'])
  assert.match(r.note, /not resolution/)
})

test('effort: no consent means do-not-collect; withdrawal deletes', () => {
  const x = mk()
  assert.equal(x.recordEffort({ memberId: 'b', minutes: 5 }).recorded, false)
  x.setEffortConsent({ memberId: 'b', collect: true })
  assert.equal(x.recordEffort({ memberId: 'b', minutes: 5 }).recorded, true)
  x.setEffortConsent({ memberId: 'b', collect: false })
  assert.equal(x.effortViewFor('b').own, null)
  assert.throws(() => x.setEffortConsent({ memberId: 'b', collect: true, purpose: 'ranking' }), /purpose_not_allowed/)
})

test('effort visibility is asymmetric: own detail, household flags only, no ranking', () => {
  const x = mk()
  x.setEffortConsent({ memberId: 'a', collect: true })
  x.setEffortConsent({ memberId: 'b', collect: true })
  for (let i = 0; i < 9; i += 1) x.recordEffort({ memberId: 'a', minutes: 1 })
  x.recordEffort({ memberId: 'b', minutes: 1 })
  assert.equal(x.effortViewFor('b').own.actions, 1)
  const flags = x.householdEffortFlags()
  assert.equal(flags.ranking, null)
  assert.equal(flags.flags[0].memberId, 'a')
})

test('second human is equal: propose, see record, claim, fulfil without agent', () => {
  const x = mk()
  assert.deepEqual(x.rightsOf('b'), {
    proposeRules: true,
    seeFullRecord: true,
    claim: true,
    fulfil: true,
    approveHigh: false,
  })
})

test('escape hatch: untyped counts, just-handle-it creates no standing permission', () => {
  const x = mk()
  assert.equal(x.untypedMessage({ by: 'b', text: 'get the good cheese if it is on offer' }).counts, true)
  assert.equal(x.justHandleIt({ by: 'b', task: 'party cake' }).standingPermissionCreated, false)
})

test('authority profile is revisable only at high stakes', () => {
  const x = mk()
  assert.throws(() => x.reviseProfile({ by: 'b', profile: 'separate-money' }), /approver_required/)
  assert.equal(x.reviseProfile({ by: 'a', profile: 'separate-money' }).profile, 'separate-money')
})

test('carrying audit asks who carries more because the protocol exists', () => {
  const x = mk()
  const rows = x.carryingAudit({ before: { a: 'remembers' }, after: { a: 'approves everything' } })
  assert.match(rows[0].question, /because the protocol exists/)
})
