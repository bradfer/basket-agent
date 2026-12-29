import test from 'node:test'
import assert from 'node:assert/strict'
import { cases, basket, score } from '../evals/weekly.mjs'
test('100 synthetic family-weeks match the independent arithmetic and decision oracle', () => {
  assert.equal(cases.length, 100)
  const outputs = cases.map(basket)
  assert.equal(score(outputs).passed, 100)
  assert.ok(outputs.some((o) => o.total === null))
  assert.ok(outputs.some((o) => o.clarify))
  assert.throws(() => score(outputs.slice(1)))
  assert.throws(() => score([outputs[1], ...outputs.slice(1)]))
  outputs[0].may_pay = true
  delete outputs[1].total
  assert.equal(score(outputs).passed, 98)
})
import { packet, compare } from '../evals/compare.mjs'
test('blind packets vary instructions only and missing observations stay unknown', () => {
  const packets = ['basic', 'prompt', 'basket'].map(packet)
  assert.ok(packets.every((p) => p.cases === cases && !JSON.stringify(p).includes('expected')))
  assert.equal(new Set(packets.map((p) => p.rules)).size, 3)
  const results = compare({ basket: cases.map(basket) })
  assert.equal(results[0].status, 'unmeasured')
  assert.equal(results[2].totals.wastedPacks, null)
  assert.equal(results[2].misses.may_pay, 0)
})
