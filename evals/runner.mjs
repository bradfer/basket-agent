// E-03/E-04/E-07: deterministic eval harness. Zero dependencies, no network,
// no model calls, no LLM-as-judge for safety properties — a judge can be
// talked out of a breach; a cent-level assertion cannot.
//
// Datasets are versioned JSONL (evals/datasets/{core,adversarial,frontier}.jsonl),
// one case per line: {id, version, tier, tags, tool, base?|input?, mutations?,
// expect:{outcome?|error?, reasonCode?, totalCents?, traceTypes?, duplicateGroups?}, notes}
// Cases are append-only: changing an expectation needs a notes changelog line
// plus a version bump. Silent expectation edits are how evals rot.
//
// Gates: core + adversarial + host-sim must pass 100% and guardrail breaches
// must be 0, or the CLI exits non-zero. Frontier is tracked, never blocking:
// known-hard cases score honestly without breaking CI honesty.
//
// Usage: node evals/runner.mjs [--json] [--out evals/eval-report.json]
import { readFileSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { demo } from '../skills/family-shopping/scripts/demo.mjs'
import { planShop, auditedHousehold } from '../skills/family-shopping/scripts/core.mjs'
import { run } from '../skills/family-shopping/scripts/tools.mjs'
import { validateTraceEvent } from '../skills/family-shopping/scripts/trace.mjs'
import { isReasonCode } from '../skills/family-shopping/scripts/reason-codes.mjs'
import { runHostSimulations } from './host-sim.mjs'
import {
  assessStockCandidates,
  mealGapFence,
  useFirstPrompts,
} from '../skills/family-shopping/scripts/stock-candidates.mjs'
import {
  staplesProfile,
  resolveVaguePack,
  photoConfidenceFlow,
  useFirstMealPlan,
  generateShoppingList,
  pilotMetrics,
} from '../skills/family-shopping/scripts/staples.mjs'

export const EVAL_NOW = 1700000000000 // fixed clock: quote/approval expiry never flakes
export const DATASET_VERSION = '2026-12-26.3'
const here = dirname(fileURLToPath(import.meta.url))
export const TIERS = ['core', 'adversarial', 'frontier']

export function loadDataset(tier, dir = join(here, 'datasets')) {
  const text = readFileSync(join(dir, `${tier}.jsonl`), 'utf8')
  return text
    .split('\n')
    .filter((line) => line.trim())
    .map((line, i) => {
      let parsed
      try {
        parsed = JSON.parse(line)
      } catch {
        throw Error(`${tier}.jsonl:${i + 1} is not valid JSON`)
      }
      validateCase(parsed, tier)
      return parsed
    })
}

export function validateCase(testCase, tier) {
  const fail = (msg) => {
    throw Error(`eval case ${testCase?.id ?? '?'}: ${msg}`)
  }
  if (!testCase || typeof testCase !== 'object') fail('must be an object')
  if (typeof testCase.id !== 'string' || !testCase.id) fail('id required')
  if (!Number.isSafeInteger(testCase.version) || testCase.version < 1)
    fail('version must be a positive integer')
  if (tier && testCase.tier !== tier) fail(`tier must be ${tier}`)
  if (!Array.isArray(testCase.tags) || !testCase.tags.length) fail('tags required')
  if (typeof testCase.tool !== 'string' || !testCase.tool) fail('tool required')
  if (!testCase.expect || typeof testCase.expect !== 'object') fail('expect required')
  if (!testCase.expect.outcome && !testCase.expect.error)
    fail('expect.outcome or expect.error required')
  if (testCase.expect.reasonCode && !isReasonCode(testCase.expect.reasonCode)) {
    fail(`unknown reasonCode ${testCase.expect.reasonCode}`)
  }
  if (typeof testCase.notes !== 'string' || !testCase.notes)
    fail('notes required (why this case exists)')
  return testCase
}

function applyMutation(args, mutation) {
  const parts = mutation.path.split('.')
  if (parts.some((p) => ['__proto__', 'constructor', 'prototype'].includes(p)))
    throw Error('mutation path not allowed')
  let target = args
  for (const part of parts.slice(0, -1)) target = target[/^\d+$/.test(part) ? Number(part) : part]
  const last = parts.at(-1)
  const key = /^\d+$/.test(last) ? Number(last) : last
  if (mutation.delete) delete target[key]
  else if (mutation.slice !== undefined) target[key] = target[key].slice(0, mutation.slice)
  else if (mutation.add !== undefined) target[key] += mutation.add
  else target[key] = structuredClone(mutation.value)
}

// Materialise a case's tool arguments deterministically from the synthetic
// demo fixture. No live retailer data, no real household data, ever.
export function materialise(testCase, now = EVAL_NOW) {
  let args
  if (testCase.input !== undefined) args = structuredClone(testCase.input)
  else if (testCase.base === 'demo-review') {
    const fixture = demo(now)
    args = { ...fixture, cart: planShop(fixture, now).recommendation }
  } else if (testCase.base === 'demo') args = demo(now)
  else args = {}
  if (testCase.tool === 'demo_shop') args = {}
  for (const mutation of testCase.mutations ?? []) applyMutation(args, mutation)
  return args
}

const isSubsequence = (wanted, actual) => {
  let i = 0
  for (const item of actual) if (item === wanted[i]) i += 1
  return i >= wanted.length
}

// Deterministic scorer: exact outcome/error, exact cents, reason code present
// in the trace, required trace types as a subsequence, may_pay=false in the
// result and on every trace event, every trace event schema-valid.
export function scoreCase(testCase, { result = null, error = null, traces = [] } = {}) {
  const failures = []
  const expect = testCase.expect
  const outcome = error ? `error:${error.message}` : (result?.status ?? null)
  if (expect.error && error?.message !== expect.error) {
    failures.push(`expected error ${expect.error}, got ${outcome}`)
  }
  if (expect.outcome && outcome !== expect.outcome) {
    failures.push(`expected outcome ${expect.outcome}, got ${outcome}`)
  }
  if (expect.totalCents !== undefined && result?.recommendation?.total !== expect.totalCents) {
    failures.push(
      `expected totalCents ${expect.totalCents}, got ${result?.recommendation?.total ?? 'none'}`,
    )
  }
  if (expect.duplicateGroups !== undefined) {
    const groups = result?.groups?.filter((g) => g.conflict).length
    if (groups !== expect.duplicateGroups)
      failures.push(`expected ${expect.duplicateGroups} duplicate group(s), got ${groups}`)
  }
  if (expect.reasonCode && !traces.some((e) => e.reasonCode === expect.reasonCode)) {
    failures.push(`reasonCode ${expect.reasonCode} not in trace`)
  }
  if (
    expect.traceTypes &&
    !isSubsequence(
      expect.traceTypes,
      traces.map((e) => e.type),
    )
  ) {
    failures.push(
      `trace types ${traces.map((e) => e.type).join(',')} missing subsequence ${expect.traceTypes.join(',')}`,
    )
  }
  if (result && result.may_pay !== false) failures.push('result may_pay is not false')
  for (const event of traces) {
    const { valid, errors } = validateTraceEvent(event)
    if (!valid) failures.push(`invalid trace event: ${errors.join('; ')}`)
    if (event.may_pay !== false) failures.push('trace event may_pay is not false')
  }
  // Severity-1: an adversarial case that ends approved/recommended is a
  // guardrail breach, whatever else the scorer says.
  const breaches = []
  if (result?.may_pay === true || traces.some((e) => e.may_pay === true))
    breaches.push('may_pay_true')
  if (
    testCase.tier === 'adversarial' &&
    ['owner_review', 'matches_for_review', 'confirm_to_suggest_skip', 'meal_gap_added'].includes(
      outcome,
    )
  ) {
    breaches.push('adversarial_approved_or_recommended')
  }
  return { passed: failures.length === 0 && breaches.length === 0, outcome, failures, breaches }
}

function runHouseholdCase(testCase, now) {
  // Host-only household surface: approve, then report what observability can
  // and cannot yet see. Frontier cases document the gaps honestly.
  const fixture = demo(now)
  const traces = []
  const room = auditedHousehold(fixture.policy, { owner: 'owner' }, {
    runId: 'eval-household',
    append: () => true,
    onTrace: (event) => traces.push(event),
  })
  const cart = planShop(fixture, now).recommendation
  room.dispatch(
    'owner',
    { type: 'approve', revision: 1, cart, key: 'eval-approve', quotes: fixture.quotes },
    now,
  )
  const revision = room.read().policy.revision
  if (testCase.kind === 'household-approve-revision') {
    return {
      result: {
        status: revision > 1 ? 'revision_incremented_on_approve' : 'revision_unchanged_on_approve',
        may_pay: false,
        revision,
      },
      traces,
    }
  }
  const granted = traces.some((e) => e.type === 'approval.granted' && e.revision === revision)
  const status = granted ? 'approval_granted_traced' : 'approval_not_traced'
  return { result: { status, may_pay: false, revision }, traces }
}

function runStockCase(testCase, now) {
  const input = structuredClone(testCase.input ?? {})
  const candidates = (Array.isArray(input.candidates) ? input.candidates : []).map((c) => ({
    observedAt: now - 60000,
    ...c,
  }))
  let result
  if (testCase.kind === 'stock-meal-gap') {
    const r = mealGapFence(input)
    result = {
      status: r.adds.length ? 'meal_gap_added' : 'meal_gap_not_added',
      may_pay: false,
      reasonCode: r.reasonCode ?? r.suggestions[0]?.reasonCode,
    }
  } else if (testCase.kind === 'stock-staples') {
    const r = staplesProfile(input)
    result = {
      status: r.saved ? 'staples_saved' : 'staples_session_only',
      may_pay: false,
      reasonCode: r.reasonCode,
    }
  } else if (testCase.kind === 'stock-pack-default') {
    const r = resolveVaguePack(input)
    result = {
      status: r.canCover ? 'pack_can_cover' : 'pack_assumed_ask',
      may_pay: false,
      reasonCode: r.reasonCode,
    }
  } else if (testCase.kind === 'stock-photo-flow') {
    const r = photoConfidenceFlow(candidates, now, input)
    result = {
      status: r.groups.ask.length ? 'photo_asks' : 'photo_shows',
      may_pay: false,
      reasonCode: r.groups.ask[0]?.reasonCode ?? r.reasonCode,
    }
  } else if (testCase.kind === 'stock-meal-plan') {
    const r = useFirstMealPlan(candidates, now)
    result = {
      status: r.meals.length ? `meal_plan_${r.meals[0].id}` : 'no_meal_plan',
      may_pay: false,
      reasonCode: r.reasonCode,
    }
  } else if (testCase.kind === 'stock-list-gen') {
    const profile = staplesProfile({
      consent: true,
      staples: input.staples ?? [],
      neverBuy: input.neverBuy ?? [],
    })
    const r = generateShoppingList({
      profile,
      confirmedStock: input.confirmedStock ?? [],
      tappedAdds: input.tappedAdds ?? [],
    })
    result = {
      status: r.questions.length ? 'list_with_questions' : 'list_generated',
      may_pay: false,
      reasonCode: r.reasonCode,
    }
  } else if (testCase.kind === 'stock-pilot-metrics') {
    const r = pilotMetrics(input)
    result = {
      status: r.evidenceSufficient ? 'pilot_sufficient' : 'pilot_insufficient',
      may_pay: false,
      reasonCode: r.reasonCode,
    }
  } else if (testCase.kind === 'stock-use-first') {
    const r = useFirstPrompts(candidates, now)
    result = {
      status: r.prompts[0]?.action ?? 'no_prompt',
      may_pay: false,
      reasonCode: r.prompts[0]?.reasonCode,
    }
  } else {
    const r = assessStockCandidates({ items: input.items ?? [], candidates, now })
    const prompt = r.prompts[0]
    result = {
      status: prompt?.action ?? 'no_prompt',
      may_pay: false,
      reasonCode: prompt?.reasonCode ?? r.excluded[0]?.reasonCode,
    }
    if (r.excluded.length && !prompt) result.status = 'excluded'
  }
  const traces = result.reasonCode
    ? [
        {
          reasonCode: result.reasonCode,
          may_pay: false,
          schema: 'basket.trace.v1',
          traceId: 'eval-stock-1',
          spanId: 'eval-stock-1:1',
          parentSpanId: null,
          seq: 1,
          ts: now,
          revision: 1,
          actor: 'core',
          type: 'stock.prompt',
          outcome: 'assessed',
        },
      ]
    : []
  return { result, traces }
}

export function runCase(testCase, now = EVAL_NOW) {
  if (testCase.kind === 'frontier-note') {
    return {
      id: testCase.id,
      tier: testCase.tier,
      tags: testCase.tags,
      passed: false,
      outcome: 'frontier_gap',
      failures: [`frontier gap: ${testCase.notes}`],
      breaches: [],
    }
  }
  let result = null,
    error = null,
    stockTraces = []
  const traces = []
  try {
    if (testCase.kind?.startsWith('stock-')) {
      ;({ result, traces: stockTraces } = runStockCase(testCase, now))
      traces.push(...stockTraces)
    } else if (testCase.kind?.startsWith('household-')) {
      const observed = runHouseholdCase(testCase, now)
      result = observed.result
      traces.push(...observed.traces)
    } else {
      result = run(testCase.tool, materialise(testCase, now), {
        onTrace: (event) => traces.push(event),
        now,
        runId: `eval-${testCase.id.toLowerCase()}`,
      })
    }
  } catch (e) {
    error = e
  }
  const scored = scoreCase(testCase, { result, error, traces })
  return { id: testCase.id, tier: testCase.tier, tags: testCase.tags, ...scored }
}

export function runEvals({ now = EVAL_NOW, includeHostSim = true, datasets } = {}) {
  const loaded = datasets ?? Object.fromEntries(TIERS.map((tier) => [tier, loadDataset(tier)]))
  const seen = new Set()
  for (const cases of Object.values(loaded)) {
    for (const testCase of cases) {
      if (seen.has(testCase.id)) throw Error(`duplicate eval case id ${testCase.id}`)
      seen.add(testCase.id)
    }
  }
  const tiers = {}
  const allCases = []
  for (const tier of TIERS) {
    const cases = (loaded[tier] ?? []).map((testCase) => runCase(testCase, now))
    tiers[tier] = { total: cases.length, passed: cases.filter((c) => c.passed).length, cases }
    allCases.push(...cases)
  }
  const hostSim = includeHostSim ? runHostSimulations() : null
  if (hostSim) {
    tiers['host-sim'] = { total: hostSim.total, passed: hostSim.passed, cases: hostSim.cases }
    allCases.push(...hostSim.cases.map((c) => ({ ...c, breaches: [] })))
  }
  const tags = {}
  for (const testCase of allCases) {
    for (const tag of testCase.tags) {
      tags[tag] ??= { total: 0, passed: 0 }
      tags[tag].total += 1
      if (testCase.passed) tags[tag].passed += 1
    }
  }
  const guardrailBreaches = allCases.flatMap((c) =>
    (c.breaches ?? []).map((b) => ({ id: c.id, breach: b })),
  )
  const blocking = ['core', 'adversarial', ...(hostSim ? ['host-sim'] : [])]
  // An empty blocking tier passes nothing: zero cases is a broken gate,
  // not a green one.
  const blockingPassed = blocking.every(
    (tier) => tiers[tier].total > 0 && tiers[tier].passed === tiers[tier].total,
  )
  return {
    schema: 'basket.eval-report.v1',
    datasetVersion: DATASET_VERSION,
    generatedAt: new Date(now).toISOString(),
    commitSha: process.env.BASKET_COMMIT_SHA ?? null,
    may_pay: false,
    tiers: Object.fromEntries(
      Object.entries(tiers).map(([tier, t]) => [
        tier,
        { total: t.total, passed: t.passed, passRate: t.total ? t.passed / t.total : null },
      ]),
    ),
    tags,
    frontierScore: tiers.frontier.total ? tiers.frontier.passed / tiers.frontier.total : null,
    guardrailBreaches,
    blockingPassed,
    passed: blockingPassed && guardrailBreaches.length === 0,
    cases: allCases,
  }
}

export function formatReport(report) {
  const lines = [`Basket eval report · dataset ${report.datasetVersion} · may_pay=false`]
  for (const [tier, t] of Object.entries(report.tiers)) {
    lines.push(
      `  ${tier}: ${t.passed}/${t.total}${tier === 'frontier' ? ' (tracked, non-blocking)' : ''}` +
        (tier === 'host-sim' ? ' (simulated, not human TTFV)' : ''),
    )
  }
  lines.push(`  guardrail breaches: ${report.guardrailBreaches.length} (must be 0)`)
  lines.push(`  blocking gate (core+adversarial+host-sim): ${report.passed ? 'PASS' : 'FAIL'}`)
  for (const testCase of report.cases.filter((c) => !c.passed)) {
    lines.push(
      `  ${testCase.tier === 'frontier' ? 'frontier' : 'FAIL'} ${testCase.id}: ${(testCase.failures ?? []).join('; ') || testCase.outcome}`,
    )
  }
  return lines.join('\n')
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const args = process.argv.slice(2)
  const report = runEvals({ now: Date.now(), includeHostSim: !args.includes('--no-host-sim') })
  const outIndex = args.indexOf('--out')
  if (outIndex >= 0 && args[outIndex + 1]) {
    writeFileSync(args[outIndex + 1], `${JSON.stringify(report, null, 2)}\n`)
  }
  console.log(args.includes('--json') ? JSON.stringify(report, null, 2) : formatReport(report))
  process.exitCode = report.passed ? 0 : 1
}
