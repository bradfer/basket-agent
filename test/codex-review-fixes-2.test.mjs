import test from 'node:test'
import assert from 'node:assert/strict'
import { createCollaboration } from '../experiments/collaboration/collaboration.mjs'
import { platformRecord } from '../experiments/judgement-ledger/judgement-ledger.mjs'
import { bridgeStockCandidates } from '../skills/family-shopping/scripts/stock-candidates.mjs'
import { assessApprovalChange, ownerTolerances } from '../skills/family-shopping/scripts/approval.mjs'
import { runEvals, materialise } from '../evals/runner.mjs'
import { run } from '../skills/family-shopping/scripts/tools.mjs'

const NOW = 1700000000000
let n = 0
const key = () => `x-${(n += 1)}`
const human = (memberId) => ({ kind: 'human', memberId })

function collab() {
  const c = createCollaboration({
    householdId: 'h',
    members: [
      { id: 'a', name: 'A', role: 'approver' },
      { id: 'b', name: 'B', role: 'contributor' },
    ],
  })
  c.dispatch({
    type: 'open-instance',
    actor: human('a'),
    idempotencyKey: key(),
    payload: { instanceId: 'w', budgetCents: 5000 },
  })
  const rev = () => c.viewFor('w', 'a').revision
  const send = (type, actor, payload) =>
    c.dispatch({ type, actor, instanceId: 'w', expectedRevision: rev(), idempotencyKey: key(), payload })
  return { c, send }
}

test('codex2: contributor cannot self-promote to approver via participants', () => {
  const { c } = collab()
  assert.throws(
    () =>
      c.dispatch({
        type: 'open-instance',
        actor: human('b'),
        idempotencyKey: key(),
        payload: { instanceId: 'w2', budgetCents: 100, participants: { b: 'approver' } },
      }),
    /participants_invalid/,
  )
})

test('codex2: private item unactionable and total redacted for non-owner', () => {
  const { c, send } = collab()
  send('request', human('a'), { itemId: 'surprise', tier: 'private', reason: 'gift' })
  assert.throws(() => send('hold', human('b'), { itemId: 'surprise' }), /item_unknown/)
  assert.throws(() => send('claim', human('b'), { itemId: 'surprise' }), /item_unknown/)
  send('propose-basket', human('a'), {
    proposalId: 'p1',
    lines: [{ itemId: 'surprise', amountCents: 999 }],
    totalCents: 999,
  })
  assert.equal(c.viewFor('w', 'b').proposals[0].totalCents, null)
})

test('codex2: duplicate proposal lines and repeat fulfilment refused', () => {
  const { c, send } = collab()
  send('request', human('a'), { itemId: 'milk' })
  assert.throws(
    () =>
      send('propose-basket', human('a'), {
        proposalId: 'p1',
        lines: [
          { itemId: 'milk', amountCents: 200 },
          { itemId: 'milk', amountCents: 200 },
        ],
        totalCents: 400,
      }),
    /duplicate_line/,
  )
  send('claim', human('a'), { itemId: 'milk' })
  send('fulfil', human('a'), { itemId: 'milk', amountCents: 200 })
  assert.throws(() => send('fulfil', human('a'), { itemId: 'milk', amountCents: 1 }), /item_fulfilled/)
  assert.throws(() => send('claim', human('b'), { itemId: 'milk' }), /item_fulfilled/)
})

test('codex2: unknown stock decision never confirms', () => {
  const items = [{ id: 'milk', pack: '2L', qty: 2 }]
  const r = bridgeStockCandidates({
    policy: { household: 'home', revision: 4, items },
    members: { a: 'owner' },
    actor: 'a',
    at: NOW,
    candidates: [
      {
        candidateId: 'c1',
        itemId: 'milk',
        rawLabel: 'milk 2L',
        pack: '2L',
        qtyEstimate: 2,
        qtyBasis: 'counted',
        location: 'fridge',
        opened: false,
        confidence: 'high',
        source: 'photo',
        evidenceRef: 'photo-1',
        observedAt: NOW - 60000,
      },
    ],
    decisions: [{ candidateId: 'c1', decision: 'maybe' }],
  })
  assert.equal(r.events.length, 0)
  assert.equal(r.refused[0].reasonCode, 'BSK-STK-INVALID-DECISION')
})

test('codex2: offsetting fee/discount change is not exact', () => {
  const base = {
    lines: [{ id: 'milk', sku: 's1', pack: '2L', qty: 1, unit: 1000 }],
    total: 1000,
    fees: 0,
    discount: 0,
  }
  const changed = { ...structuredClone(base), fees: 500, discount: 500 }
  const v = assessApprovalChange({
    approvedCart: base,
    changedCart: changed,
    tolerances: ownerTolerances({ maxCumulativeDriftCents: 100000, maxTotalDeltaCents: 100000 }),
  })
  assert.notEqual(v.outcome, 'exact')
})

test('codex2: duplicate/substituted arrived entries do not reconcile clean', () => {
  const r = platformRecord({
    approved: [{ item: 'milk', cents: 200 }],
    quoted: [{ item: 'milk', cents: 200 }],
    arrived: [
      { item: 'milk', cents: 200, substituted: true },
      { item: 'milk', cents: 200 },
    ],
  })
  assert.equal(r.clean, false)
  assert.ok(r.exceptions.some((e) => e.kind === 'duplicate-arrived-entries'))
})

test('codex2: empty eval tiers fail the blocking gate; proto mutation refused', () => {
  const r = runEvals({ datasets: { core: [], adversarial: [], frontier: [], 'host-sim': [] } })
  assert.equal(r.passed, false)
  assert.throws(
    () =>
      materialise({
        tool: 'demo_shop',
        mutations: [{ path: '__proto__.polluted', value: 1 }],
      }),
    /mutation path not allowed/,
  )
  assert.equal({}.polluted, undefined)
})

test('codex2: deeply nested tool args are invalid_input, not a crash', () => {
  let deep = []
  let cur = deep
  for (let i = 0; i < 200; i += 1) {
    const next = []
    cur.push(next)
    cur = next
  }
  assert.throws(() => run('demo_shop', { deep }), /invalid_input/)
})
