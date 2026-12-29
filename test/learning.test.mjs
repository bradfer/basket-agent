import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import {
  moduleMenu,
  policyStaples,
  proposeLearning,
  reviewLearning,
} from '@bradfer/basket-agent/household'
const policy = JSON.parse(
  readFileSync(new URL('../examples/household-policy.example.json', import.meta.url)),
)
function sample() {
  return {
    policy: structuredClone(policy),
    household: 'fixture',
    consent: true,
    weeks: [1, 2, 3, 4].map((week) => ({
      household: 'fixture',
      week,
      version: 1,
      lines: policy.staples.map(({ item: id, pack }) => ({
        id,
        pack,
        confirmed: true,
        short: Number(id === 'milk' && week > 1),
        wasted: Number(id === 'bread'),
      })),
    })),
  }
}
test('four weeks give bounded drafts, no automatic write, no private profile output', () => {
  const input = sample(),
    before = structuredClone(input),
    r = proposeLearning(input)
  assert.deepEqual(
    r.suggestions.map((s) => [s.id, s.minimum]),
    [
      ['milk', 2],
      ['bread', 0],
    ],
  )
  const d = {
    actor: 'parent-a',
    household: 'fixture',
    version: 1,
    through: 4,
    accepted: true,
    choice: r.suggestions[0],
  }
  assert.equal(reviewLearning(input, d).status, 'draft')
  assert.equal(reviewLearning(input, { ...d, accepted: false }).status, 'unchanged')
  for (const change of [
    { actor: 'parent-b' },
    { version: 2 },
    { through: 5 },
    { household: 'other' },
    { choice: { ...d.choice, minimum: 9 } },
  ]) {
    assert.throws(() => reviewLearning(input, { ...d, ...change }))
  }
  assert.deepEqual(input, before)
  assert.equal(JSON.stringify(r).includes('parent-a'), false)
  input.consent = false
  assert.equal(proposeLearning(input).status, 'disabled')
  assert.throws(() => reviewLearning(input, d))
})
test('conflict, missing confirmation, mismatched packs and exclusions suppress suggestions', () => {
  for (const change of [{ wasted: 1 }, { confirmed: false }, { pack: '1L' }]) {
    const input = sample()
    Object.assign(input.weeks[0].lines[0], change)
    assert.deepEqual(
      proposeLearning(input).suggestions.map((x) => x.id),
      ['bread'],
    )
  }
  const input = sample()
  input.policy.neverBuy = ['milk', 'bread']
  assert.equal(proposeLearning(input).status, 'no_change')
  assert.equal(policyStaples(input.policy).staples.length, 1)
})
test('reject duplicate weeks, duplicate lines, mixed households and revisions', () => {
  for (const patch of [{ week: 2 }, { household: 'elsewhere' }, { version: 2 }]) {
    const input = sample()
    Object.assign(input.weeks[0], patch)
    assert.throws(() => proposeLearning(input))
  }
  const input = sample()
  input.weeks[0].lines.push(input.weeks[0].lines[0])
  assert.throws(() => proposeLearning(input))
})
test('every advertised module resolves through a public host import', async () => {
  for (const m of moduleMenu().modules) {
    const api = await import(m.hostImport)
    for (const name of m.functions) assert.equal(typeof api[name], 'function')
    assert.equal(m.may_pay, false)
  }
})
