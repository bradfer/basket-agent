import test from 'node:test'
import assert from 'node:assert/strict'
import { reviewStock } from '../skills/family-shopping/scripts/core.mjs'

const milk = { id: 'milk', pack: '2L', qty: 2, requires: [], category: 'food' }
const eggs = { id: 'eggs', pack: '6', qty: 1, requires: [], category: 'food' }
const policy = { household: 'home', revision: 4, items: [milk, eggs] }
const input = {
  policy,
  members: { a: 'owner', b: 'member', c: 'agent' },
  maxAgeMs: 100,
  replaceable: ['milk'],
}
const event = (key, type, fields = {}) => ({
  key,
  type,
  at: 100,
  actor: 'a',
  household: 'home',
  revision: 4,
  id: 'milk',
  ...fields,
})
const full = event('one', 'confirm', { pack: '2L', qty: 2, actor: 'b' })
const skip = event('two', 'skip', { basedOn: 'one' })
const run = (...events) => reviewStock({ ...input, events }, 150)

for (const [reason, action, events] of [
  ['empty', 'keep', [{ ...full, qty: 0 }]],
  ['partial', 'keep', [{ ...full, qty: 1 }]],
  ['unknown', 'keep', []],
  ['stale', 'ask', [{ ...full, at: 50 }]],
  ['different_pack', 'ask', [{ ...full, pack: '1L', qty: 4 }]],
  ['unconfirmed', 'ask', [{ ...full, actor: 'c', type: 'prediction' }]],
  ['conflict', 'ask', [full, { ...full, key: 'other', actor: 'a', qty: 0 }]],
  ['covered', 'suggest_skip', [full]],
  ['covered', 'suggest_skip', [{ ...full, qty: 3 }]],
])
  test('T13 ' + reason + ' → ' + action, () => {
    const r = run(...events)
    assert.equal(r.decisions[0].reason, reason)
    assert.equal(r.decisions[0].action, action)
    assert.deepEqual(r.items, policy.items)
    assert.equal(r.may_pay, false)
  })

test('T13 undo restores exact list, dietary requirements and item order', () => {
  assert.deepEqual(run(full, skip).items, [eggs])
  const restored = run(full, skip, event('three', 'undo', { basedOn: 'two' }))
  assert.deepEqual(restored.items, policy.items)
  restored.items[0].requires.push('x')
  assert.deepEqual(milk.requires, [])
  assert.deepEqual(
    restored.audit.map((x) => x.type),
    ['confirm', 'skip', 'undo'],
  )
})
test('T13 new observation, correction or expiry retires a skip', () => {
  const corrected = event('three', 'correct', { qty: 0, pack: '2L' })
  assert.deepEqual(run(full, skip, corrected).items, policy.items)
  assert.equal(run(full, skip, { ...full, key: 'new' }).decisions[0].action, 'suggest_skip')
  assert.deepEqual(reviewStock({ ...input, events: [full, skip] }, 200).items, policy.items)
  const conflict = { ...full, key: 'other', qty: 0 }
  assert.equal(run(full, conflict, { ...corrected, qty: 3 }).decisions[0].action, 'suggest_skip')
  assert.throws(() => run(full, conflict, skip), /skip_not_confirmed/)
})
test('T13 untouched by default and extra purchase remains requested', () => {
  const r = reviewStock({ ...input, events: [full], replaceable: [] }, 150)
  assert.equal(r.decisions[0].reason, 'explicit_purchase')
  assert.deepEqual(r.items, policy.items)
  assert.throws(
    () => reviewStock({ ...input, replaceable: [], events: [full, skip] }, 150),
    /skip_not_confirmed/,
  )
})
test('T13 both items covered still require review of an empty draft', () => {
  const events = [
    full,
    skip,
    { ...full, id: 'eggs', key: 'eggs', pack: '6' },
    { ...skip, id: 'eggs', key: 'skipEggs', basedOn: 'eggs' },
  ]
  const r = reviewStock({ ...input, events, replaceable: ['milk', 'eggs'] }, 150)
  assert.equal(r.next, 'review_empty_list')
  assert.equal(r.items.length, 0)
})
test('T13 reject stale decisions, duplicate events, revocation and mixed contexts', () => {
  for (const patch of [
    { actor: 'b' },
    { actor: 'c' },
    { actor: 'unknown' },
    { revision: 3 },
    { household: 'elsewhere' },
    { at: 99 },
    { at: 151 },
    { key: 'one' },
    { basedOn: 'stale' },
    { id: 'eggs' },
  ]) {
    assert.throws(() => run(full, { ...skip, ...patch }))
  }
  assert.throws(() => run({ ...full, actor: 'c' }), /stock_denied/)
  assert.throws(() => run({ ...full, qty: -1 }))
  assert.throws(() => run(full, skip, event('three', 'undo', { basedOn: 'wrong' })))
  assert.throws(() => run({ ...full, type: 'prediction' }, skip))
  assert.throws(() =>
    reviewStock({ ...input, events: [full, skip], members: { b: 'member' } }, 150),
  )
})
test('T13 effort and misses remain unknown until explicitly reported', () => {
  assert.deepEqual(run().metrics, {
    corrections: 0,
    maintenanceMinutes: null,
    missedEssentials: null,
  })
  const events = [
    full,
    { ...full, actor: 'a', key: 'c', type: 'correct', qty: 0 },
    event('effort', 'effort', { seconds: 90 }),
    event('week', 'outcome', { missedEssentials: 1 }),
  ]
  assert.deepEqual(run(...events).metrics, {
    corrections: 1,
    maintenanceMinutes: 1.5,
    missedEssentials: 1,
  })
  assert.deepEqual(run(...events), run(...events))
})
