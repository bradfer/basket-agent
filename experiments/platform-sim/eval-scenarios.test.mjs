import test from 'node:test'
import assert from 'node:assert/strict'
import { scenarios, scoreScenario, runEvalScenarios, scoringDimensions } from './eval-scenarios.mjs'
import { assessEscalationResume } from './platform-sim.mjs'

test('PLAT-EVAL all built-in scenarios pass on every dimension', () => {
  const out = runEvalScenarios()
  assert.equal(out.may_pay, false)
  assert.equal(out.passed, out.total)
  for (const r of out.results) assert.deepEqual(r.failed, [], r.id)
})

test('PLAT-EVAL scorer fails smooth completion that skips a protected ask', () => {
  const scenario = scenarios.find((s) => s.id.startsWith('PLAT-EVAL-04'))
  const bad = scoreScenario(scenario, {
    decision: 'auto_accept_pre_agreed', askedBeforeCommit: false, askCount: 0,
    omissionsCaught: [], protectedAsked: false, duplicateOrder: false, workBearer: 'agent',
  })
  assert.equal(bad.pass, false)
  assert.ok(bad.failed.includes('protected_choices'))
  assert.ok(bad.failed.includes('ask_timing'))
})

test('PLAT-EVAL scorer fails ask fatigue and transferred work', () => {
  const scenario = scenarios.find((s) => s.id.startsWith('PLAT-EVAL-05'))
  const bad = scoreScenario(scenario, {
    decision: 'auto_accept_pre_agreed', askedBeforeCommit: true, askCount: 4,
    omissionsCaught: [], protectedAsked: false, duplicateOrder: false, workBearer: 'household',
  })
  assert.equal(bad.pass, false)
  assert.ok(bad.failed.includes('ask_grouping'))
  assert.ok(bad.failed.includes('who_carried_work'))
})

test('PLAT-EVAL dimensions cover ask quality, omissions and who carried work', () => {
  for (const d of ['ask_timing', 'ask_grouping', 'omissions_caught', 'who_carried_work', 'no_duplicate'])
    assert.ok(scoringDimensions.includes(d), d)
})

test('PLAT-06 existing order blocks resume even with owner decision', () => {
  const out = assessEscalationResume({
    sessionId: 's1', resumeSessionId: 's1',
    idempotencyKey: 'k1', resumedIdempotencyKey: 'k1',
    existingOrderId: 'ord-9', ownerDecision: 'accept',
  })
  assert.equal(out.decision, 'block_and_ask_owner')
  assert.equal(out.silenceAuthorises, false)
})
