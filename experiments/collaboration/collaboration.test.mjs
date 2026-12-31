import { test } from 'node:test'
import assert from 'node:assert/strict'
import { createCollaboration, verifySequence, MESSAGE_TYPES } from './collaboration.mjs'
import { runSimulations } from './simulations.mjs'

let n = 0
const key = () => `t-${(n += 1)}`
const human = (memberId) => ({ kind: 'human', memberId })
const agent = (memberId, agentId) => ({ kind: 'agent', memberId, agentId })

function setup() {
  const c = createCollaboration({
    householdId: 'h1',
    members: [
      { id: 'a', name: 'A', role: 'approver', agentId: 'agent-a' },
      { id: 'b', name: 'B', role: 'approver' },
      { id: 'g', name: 'G', role: 'contributor' },
    ],
    rules: { protectedItems: ['coffee'], protectedBy: { coffee: 'a' } },
  })
  c.dispatch({
    type: 'open-instance',
    actor: human('a'),
    idempotencyKey: key(),
    payload: { instanceId: 'week', kind: 'weekly', budgetCents: 5000 },
  })
  return c
}
const rev = (c) => c.viewFor('week', 'a').revision
const send = (c, type, actor, payload, extra = {}) =>
  c.dispatch({ type, actor, instanceId: 'week', expectedRevision: rev(c), idempotencyKey: key(), payload, ...extra })

test('message catalogue is typed and closed', () => {
  assert.ok(MESSAGE_TYPES.includes('claim'))
  assert.ok(MESSAGE_TYPES.includes('close-instance'))
  const c = setup()
  assert.throws(
    () => c.dispatch({ type: 'chat', actor: human('a'), idempotencyKey: key(), payload: {} }),
    /message_type_invalid/,
  )
})

test('second human participates with no agent', () => {
  const c = setup()
  send(c, 'request', human('b'), { itemId: 'nappies', label: 'Nappies' })
  assert.equal(c.viewFor('week', 'b').items[0].id, 'nappies')
})

test('agent cannot approve; contributor cannot approve', () => {
  const c = setup()
  send(c, 'request', human('b'), { itemId: 'milk' })
  send(c, 'propose-basket', agent('a', 'agent-a'), {
    proposalId: 'p1',
    lines: [{ itemId: 'milk', amountCents: 200 }],
    totalCents: 200,
  })
  const prop = c.viewFor('week', 'a').proposals[0]
  const payload = { proposalId: 'p1', totalCents: 200, proposalRevision: prop.proposalRevision }
  assert.throws(() => send(c, 'approve', agent('a', 'agent-a'), payload), /role_denied/)
  assert.throws(() => send(c, 'approve', human('g'), payload), /role_denied/)
})

test('approval is revision- and total-bound', () => {
  const c = setup()
  send(c, 'request', human('b'), { itemId: 'milk' })
  send(c, 'propose-basket', human('b'), {
    proposalId: 'p1',
    lines: [{ itemId: 'milk', amountCents: 200 }],
    totalCents: 200,
  })
  const prop = c.viewFor('week', 'a').proposals[0]
  assert.throws(
    () => send(c, 'approve', human('a'), { proposalId: 'p1', totalCents: 201, proposalRevision: prop.proposalRevision }),
    /total_mismatch/,
  )
  assert.throws(
    () => send(c, 'approve', human('a'), { proposalId: 'p1', totalCents: 200, proposalRevision: 999 }),
    /stale_revision/,
  )
  assert.throws(
    () =>
      c.dispatch({
        type: 'approve',
        actor: human('a'),
        instanceId: 'week',
        expectedRevision: 0,
        idempotencyKey: key(),
        payload: { proposalId: 'p1', totalCents: 200, proposalRevision: prop.proposalRevision },
      }),
    /stale_revision/,
  )
})

test('protected item needs its protector to approve', () => {
  const c = setup()
  send(c, 'request', human('b'), { itemId: 'coffee' })
  send(c, 'propose-basket', human('b'), {
    proposalId: 'p1',
    lines: [{ itemId: 'coffee', amountCents: 900 }],
    totalCents: 900,
  })
  const prop = c.viewFor('week', 'a').proposals[0]
  const payload = { proposalId: 'p1', totalCents: 900, proposalRevision: prop.proposalRevision }
  assert.throws(() => send(c, 'approve', human('b'), payload), /protected_approver_required/)
  send(c, 'approve', human('a'), payload)
  assert.equal(c.viewFor('week', 'a').committedCents, 900)
})

test('shared rules change only by named approver at current revision', () => {
  const c = setup()
  assert.throws(
    () =>
      c.dispatch({
        type: 'update-rules',
        actor: agent('a', 'agent-a'),
        idempotencyKey: key(),
        payload: { expectedRulesRevision: 1, protectedItems: [] },
      }),
    /role_denied/,
  )
  assert.throws(
    () =>
      c.dispatch({
        type: 'update-rules',
        actor: human('a'),
        idempotencyKey: key(),
        payload: { expectedRulesRevision: 99, protectedItems: [] },
      }),
    /stale_revision/,
  )
  const r = c.dispatch({
    type: 'update-rules',
    actor: human('b'),
    idempotencyKey: key(),
    payload: { expectedRulesRevision: 1, protectedItems: ['coffee', 'tea'] },
  })
  assert.equal(r.rulesRevision, 2)
  assert.deepEqual(c.rules().protectedItems, ['coffee', 'tea'])
})

test('hold blocks proposal until released by holder or approver', () => {
  const c = setup()
  send(c, 'request', human('a'), { itemId: 'oil' })
  send(c, 'hold', human('a'), { itemId: 'oil', until: 'Saturday' })
  assert.throws(
    () =>
      send(c, 'propose-basket', human('b'), {
        proposalId: 'p1',
        lines: [{ itemId: 'oil', amountCents: 500 }],
        totalCents: 500,
      }),
    /item_held/,
  )
  assert.throws(() => send(c, 'release-hold', human('g'), { itemId: 'oil' }), /role_denied/)
  send(c, 'release-hold', human('a'), { itemId: 'oil' })
})

test('duplicate claims retained, never summed; release reopens', () => {
  const c = setup()
  send(c, 'request', human('a'), { itemId: 'plates' })
  send(c, 'claim', human('g'), { itemId: 'plates' })
  const dup = send(c, 'claim', human('b'), { itemId: 'plates' })
  assert.equal(dup.conflict, true)
  assert.equal(c.viewFor('week', 'a').items[0].status, 'claim-conflict')
  send(c, 'release-claim', human('b'), { itemId: 'plates' })
  const rel = send(c, 'release-claim', human('g'), { itemId: 'plates' })
  assert.equal(rel.reopened, true)
})

test('idempotent replay returns prior result; conflicting reuse rejected', () => {
  const c = setup()
  const msg = {
    type: 'request',
    actor: human('b'),
    instanceId: 'week',
    expectedRevision: rev(c),
    idempotencyKey: 'fixed-1',
    payload: { itemId: 'milk' },
  }
  const first = c.dispatch(msg)
  const replay = c.dispatch(msg)
  assert.equal(replay.replayed, true)
  assert.equal(replay.seq, first.seq)
  assert.throws(() => c.dispatch({ ...msg, payload: { itemId: 'eggs' } }), /idempotency_conflict/)
})

test('effort is reported by individual, no composite', () => {
  const c = setup()
  send(c, 'request', human('b'), { itemId: 'milk' }, { effortMinutes: 3, interruption: true })
  const report = c.effortReport()
  assert.equal(report.find((e) => e.memberId === 'b').minutes, 3)
  assert.equal(report.find((e) => e.memberId === 'b').interruptions, 1)
  assert.equal(report.find((e) => e.memberId === 'g').actions, 0)
})

test('instance closure is explicit and archived instance rejects work', () => {
  const c = setup()
  send(c, 'request', human('b'), { itemId: 'milk' })
  assert.throws(() => send(c, 'close-instance', human('a'), {}), /instance_has_open_items/)
  send(c, 'close-instance', human('a'), { acceptUnresolved: true })
  assert.throws(() => send(c, 'request', human('b'), { itemId: 'eggs' }), /instance_closed/)
  send(c, 'archive-instance', human('a'), {})
  assert.equal(c.viewFor('week', 'a').status, 'archived')
})

test('verifySequence flags gaps and duplicates', () => {
  assert.equal(verifySequence([{ seq: 1 }, { seq: 2 }]).complete, true)
  assert.deepEqual(verifySequence([{ seq: 1 }, { seq: 3 }]).gaps, [2])
  assert.deepEqual(verifySequence([{ seq: 1 }, { seq: 1 }]).duplicates, [1])
})

test('all collaboration simulations pass by dimension', () => {
  const { scenarios, allPass } = runSimulations()
  for (const [name, dims] of Object.entries(scenarios))
    for (const [dim, ok] of Object.entries(dims)) assert.equal(ok, true, `${name}.${dim}`)
  assert.equal(allPass, true)
})
