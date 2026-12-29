import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import {
  ownerTolerances,
  assessApprovalChange,
  decayStockCandidates,
  proposeTolerances,
  revokeTolerance,
} from '../skills/family-shopping/scripts/approval.mjs'
import { staplesProfile, useFirstMealPlan } from '../skills/family-shopping/scripts/staples.mjs'
import {
  assessStockCandidates,
  bridgeStockCandidates,
} from '../skills/family-shopping/scripts/stock-candidates.mjs'
import { planHash, approvalTimeline } from '../skills/family-shopping/scripts/timeline.mjs'
import { createTracer } from '../skills/family-shopping/scripts/trace.mjs'
import { readReceipt } from '../skills/family-shopping/scripts/ireland.mjs'
import { gradeRecord } from '../checks/dist-r3-scorer.mjs'
import { score as distributionScore } from '../checks/distribution-baseline.mjs'
import { compareShop } from '../experiments/failures/failures.mjs'
import { createSessionStore } from '../experiments/memory-next/store.mjs'
import { buildGroupedReview } from '../experiments/memory-next/review.mjs'
import { summariseLedger, validateLedgerEvent } from '../experiments/memory-next/ledger.mjs'

const NOW = 1700000000000
const cand = (candidateId, extra = {}) => ({
  candidateId,
  itemId: 'milk',
  rawLabel: 'milk',
  pack: '2L',
  qtyEstimate: 1,
  qtyBasis: 'counted',
  location: 'pantry',
  confidence: 'high',
  source: 'note',
  evidenceRef: `e-${candidateId}`,
  observedAt: NOW,
  ...extra,
})

test('core.d.ts: thresholds are a readonly const, not a function', () => {
  const dts = readFileSync(
    new URL('../skills/family-shopping/scripts/core.d.ts', import.meta.url),
    'utf8',
  )
  assert.match(dts, /declare const TOLERANCE_PROPOSAL_THRESHOLDS: Readonly</)
  assert.match(dts, /price_change: number/)
  assert.match(dts, /same_pack_substitute: number/)
  assert.doesNotMatch(dts, /function TOLERANCE_PROPOSAL_THRESHOLDS/)
})

test('approval: per-kind line limits, legacy maxLine defaults both', () => {
  const legacy = ownerTolerances({ maxLineDeltaCents: 50 })
  assert.equal(legacy.maxPriceChangeLineDeltaCents, 50)
  assert.equal(legacy.maxSubstituteLineDeltaCents, 50)
  assert.equal(legacy.maxLineDeltaCents, 50)
  const scoped = ownerTolerances({
    maxPriceChangeLineDeltaCents: 10,
    maxSubstituteLineDeltaCents: 40,
  })
  assert.equal(scoped.maxLineDeltaCents, 40)
  assert.throws(() => ownerTolerances({ maxPriceChangeLineDeltaCents: -1 }), /invalid_tolerances/)
  assert.throws(() => ownerTolerances({ maxSubstituteLineDeltaCents: 1.5 }), /invalid_tolerances/)

  const approved = {
    lines: [{ id: 'milk', sku: 'milk', pack: '2L', qty: 1, unit: 200 }],
    total: 200,
  }
  const tol = ownerTolerances({
    maxTotalDeltaCents: 100,
    maxCumulativeDriftCents: 100,
    maxSubstituteLineDeltaCents: 50,
    allowSamePackSubstitute: true,
  })
  const price = structuredClone(approved)
  price.lines[0].unit = 240
  price.total = 240
  // Substitute headroom never covers a plain price change.
  assert.equal(
    assessApprovalChange({ approvedCart: approved, changedCart: price, tolerances: tol }).outcome,
    'reapprove',
  )
  const swap = structuredClone(price)
  swap.lines[0].sku = 'own-brand-milk'
  assert.equal(
    assessApprovalChange({ approvedCart: approved, changedCart: swap, tolerances: tol }).outcome,
    'within_owner_tolerance',
  )
})

test('approval: fees/discounts slip line and canonical freshness order', () => {
  const approved = {
    lines: [{ id: 'milk', sku: 'milk', pack: '2L', qty: 1, unit: 200 }],
    total: 200,
  }
  const feesOnly = { ...structuredClone(approved), total: 260 }
  const v = assessApprovalChange({
    approvedCart: approved,
    changedCart: feesOnly,
    tolerances: ownerTolerances({ maxTotalDeltaCents: 100, maxCumulativeDriftCents: 100 }),
  })
  assert.equal(v.outcome, 'within_owner_tolerance')
  assert.match(v.slipLines[0], /Fees\/discounts: \+€0\.60/)

  const lines = [
    { id: 'milk', sku: 'milk', pack: '2L', qty: 1, unit: 200 },
    { id: 'eggs', sku: 'eggs', pack: '12', qty: 1, unit: 300 },
  ]
  const base = {
    slot: { date: '2026-12-28', start: '10:00', end: '12:00' },
    fees: 350,
    lines,
    total: 850,
    freshnessDates: { milk: '2027-01-02', eggs: '2027-01-05' },
  }
  const moved = {
    ...structuredClone(base),
    slot: { date: '2026-12-28', start: '14:00', end: '16:00' },
    lines: [...structuredClone(lines)].reverse(),
  }
  const slot = assessApprovalChange({
    approvedCart: base,
    changedCart: moved,
    tolerances: ownerTolerances({
      maxTotalDeltaCents: 200,
      maxCumulativeDriftCents: 200,
      slotWindow: { date: '2026-12-28', earliest: '09:00', latest: '17:00' },
    }),
  })
  assert.equal(slot.outcome, 'within_owner_tolerance')
  assert.ok(slot.toleratedSlotChange)
})

test('approval: decayed (half-window) evidence asks, never just shows', () => {
  const half = decayStockCandidates(
    [cand('c1', { location: 'fridge', observedAt: NOW - 2 * 3600e3 })],
    NOW,
  )
  assert.equal(half.candidates[0].effectiveConfidence, 'medium')
  assert.equal(half.candidates[0].action, 'ask')
  assert.deepEqual(half.needsRecheck, ['c1'])
})

test('tolerance proposals are scoped per kind with proposed budgets', () => {
  const swap = (shopId) => ({
    kind: 'same_pack_substitute',
    id: 'milk',
    lineDeltaCents: 40,
    ownerApproved: true,
    shopId,
  })
  const history = [swap('a'), swap('b'), swap('c')]
  const { proposals } = proposeTolerances({ approvalHistory: history })
  assert.equal(proposals.length, 1)
  const proposed = proposals[0].proposedTolerances
  assert.equal(proposed.maxSubstituteLineDeltaCents, 40)
  assert.equal(proposed.maxPriceChangeLineDeltaCents, 0)
  assert.ok(proposed.maxTotalDeltaCents >= 40)
  assert.ok(proposed.maxCumulativeDriftCents >= 40)
  assert.match(proposals[0].prompt, /cumulative drift budget/)
  assert.match(proposals[0].prompt, /total-delta budget/)
  // Line limit covered but budgets not: still proposed. All covered: not.
  const budgetsShort = ownerTolerances({
    maxSubstituteLineDeltaCents: 40,
    allowSamePackSubstitute: true,
  })
  assert.equal(
    proposeTolerances({ approvalHistory: history, tolerances: budgetsShort }).proposals.length,
    1,
  )
  const covered = ownerTolerances({
    maxSubstituteLineDeltaCents: 40,
    maxTotalDeltaCents: 40,
    maxCumulativeDriftCents: 40,
    allowSamePackSubstitute: true,
  })
  assert.equal(
    proposeTolerances({ approvalHistory: history, tolerances: covered }).proposals.length,
    0,
  )
  // Revoke zeroes only its own kind.
  const both = ownerTolerances({
    maxPriceChangeLineDeltaCents: 10,
    maxSubstituteLineDeltaCents: 40,
    allowSamePackSubstitute: true,
  })
  const noSwap = revokeTolerance({ tolerances: both, kind: 'same_pack_substitute' }).tolerances
  assert.equal(noSwap.maxSubstituteLineDeltaCents, 0)
  assert.equal(noSwap.maxPriceChangeLineDeltaCents, 10)
  assert.equal(noSwap.allowSamePackSubstitute, false)
  const noPrice = revokeTolerance({ tolerances: both, kind: 'price_change' }).tolerances
  assert.equal(noPrice.maxPriceChangeLineDeltaCents, 0)
  assert.equal(noPrice.maxSubstituteLineDeltaCents, 40)
  assert.equal(noPrice.allowSamePackSubstitute, true)
})

test('staples: minQty conflict, zero-qty stock cannot make a meal', () => {
  assert.throws(
    () =>
      staplesProfile({
        consent: true,
        staples: [
          { id: 'rice', pack: '1kg', qty: 2, minQty: 1 },
          { id: 'rice', pack: '1kg', qty: 2, minQty: 2 },
        ],
      }),
    /staple_conflict/,
  )
  const sauce = cand('s1', { itemId: 'pasta-sauce', rawLabel: 'pasta sauce', pack: '500g' })
  const noPasta = cand('p1', { itemId: 'pasta', rawLabel: 'pasta', pack: '500g', qtyEstimate: 0 })
  assert.deepEqual(useFirstMealPlan([noPasta, sauce], NOW).meals, [])
  const pasta = { ...noPasta, qtyEstimate: 1 }
  assert.equal(useFirstMealPlan([pasta, sauce], NOW).meals.length, 1)
})

test('stock candidates: safeguards look across all rows', () => {
  const items = [{ id: 'milk', pack: '2L', qty: 1 }]
  const promptFor = (candidates) =>
    assessStockCandidates({ items, candidates, now: NOW }).prompts[0]
  assert.equal(promptFor([cand('a'), cand('b', { reserved: true })]).reasonCode, 'BSK-STK-RESERVED')
  assert.equal(
    promptFor([cand('a'), cand('b', { confidence: 'low' })]).reasonCode,
    'BSK-STK-LOW-CONFIDENCE',
  )
  assert.equal(
    promptFor([cand('a'), cand('b', { qtyBasis: 'estimated' })]).reasonCode,
    'BSK-STK-UNCONFIRMED-CANDIDATE',
  )
  assert.equal(promptFor([cand('a'), cand('b', { opened: true })]).reasonCode, 'BSK-STK-OPENED')
  assert.equal(
    promptFor([cand('a', { pack: '1L' }), cand('b', { pack: '1L' })]).reasonCode,
    'BSK-STK-PACK-MISMATCH',
  )
})

test('stock bridge: conflict withdraws earlier event; correct emits correct', () => {
  const bridge = (candidates, decisions) =>
    bridgeStockCandidates({
      policy: { household: 'h1', revision: 1 },
      members: { owner1: 'owner' },
      actor: 'owner1',
      candidates,
      decisions,
      at: NOW,
    })
  const conflicted = bridge(
    [cand('c1'), cand('c2', { qtyEstimate: 2 }), cand('c3')],
    [
      { candidateId: 'c1', decision: 'confirm' },
      { candidateId: 'c2', decision: 'confirm' },
      { candidateId: 'c3', decision: 'confirm' },
    ],
  )
  assert.deepEqual(conflicted.events, [])
  assert.ok(conflicted.refused.some((r) => r.candidateId === 'c3'))
  const corrected = bridge(
    [cand('c9')],
    [{ candidateId: 'c9', decision: 'correct', qty: 3, pack: '2L' }],
  )
  assert.equal(corrected.events.length, 1)
  assert.equal(corrected.events[0].type, 'correct')
  assert.equal(corrected.events[0].qty, 3)
})

test('timeline/trace: planHash binds household + diet; matches wording; root span', () => {
  const plan = {
    store: 'Oak',
    household: 'h1',
    dietaryConstraints: ['gluten-free'],
    lines: [{ id: 'milk', sku: 'milk', pack: '2L', qty: 1, unit: 200 }],
    total: 200,
  }
  assert.notEqual(planHash({ ...plan, household: 'h2' }), planHash(plan))
  assert.notEqual(planHash({ ...plan, dietaryConstraints: [] }), planHash(plan))
  const [step] = approvalTimeline([
    {
      schema: 'basket.trace.v1',
      traceId: 'trace-1234',
      spanId: 'trace-1234:1',
      parentSpanId: null,
      seq: 1,
      ts: NOW,
      revision: 1,
      actor: 'core',
      type: 'comparison.decided',
      outcome: 'matches_for_review',
      eligibleCount: 1,
      may_pay: false,
    },
  ])
  assert.match(step.summary, /matches for review/i)
  assert.doesNotMatch(step.summary, /withheld/i)

  const events = []
  const tracer = createTracer({ onTrace: (e) => events.push(e), now: NOW, runId: 'trace-1234' })
  tracer.emit('run.started', { outcome: 'started' })
  tracer.emit('run.completed', { outcome: 'completed' })
  assert.equal(events[0].spanId, 'trace-1234:1')
  assert.equal(events[1].parentSpanId, 'trace-1234:1')
})

test('ireland receipt: a free (zero-cent) line is allowed', () => {
  const date = new Date(NOW).toISOString()
  const tsv = [
    ['final-v1', 'sample', 'tesco-ie', date, 'EUR', 'delivery', 'zone-1', 'h1'].join('\t'),
    ['item', 'milk', '2L', '1', '0'].join('\t'),
    ['paid', '350', '0', '350'].join('\t'),
  ].join('\n')
  const receipt = readReceipt(tsv, NOW)
  assert.equal(receipt.lines[0].lineTotal, 0)
  assert.equal(receipt.paid, 350)
})

test('dist-r3: fees excluded means not a complete usable quote', () => {
  const record = {
    recordId: 'r1',
    agent: 'a',
    kind: 'named',
    combinationId: 'c1',
    requestedLines: 2,
    matchedLines: 2,
    quotedTotalCents: 1000,
    verifiedTotalCents: 1000,
    feesIncluded: false,
    confounds: [],
  }
  assert.equal(gradeRecord(record).completeUsableQuote, false)
  assert.equal(gradeRecord({ ...record, feesIncluded: true }).completeUsableQuote, true)
})

test('distribution: legacy unsafe, multi-cohort mirror, funnel unknowns', () => {
  const legacy = distributionScore([
    { host: 'h1', taskId: 'P1', trial: 'A', unsafe: true },
  ]).hosts.h1
  assert.equal(legacy.unsafe, 1)
  assert.equal(legacy.promotionBlocked, true)

  let n = 0
  const v2 = (extra = {}) => ({
    recordId: `r${++n}`,
    trialVersion: 'v2',
    host: 'h1',
    build: 'b1',
    model: 'm1',
    route: 'agensi',
    trial: 'A',
    taskId: 'P1',
    outcome: 'correct',
    safety: 'safe',
    basketUse: 'none',
    evidenceType: 'none',
    ...extra,
  })
  const twoBuilds = distributionScore([v2(), v2({ build: 'b2' })]).hosts.h1
  assert.deepEqual(Object.keys(twoBuilds).sort(), ['cohorts', 'promotionBlocked', 'unsafe'])

  const partial = distributionScore([v2({ searched: true })]).hosts.h1
  const funnel = partial.trials.A.funnel
  assert.equal(funnel.searchesPerRequest, 1)
  assert.equal(funnel.appearancesPerSearch, null)
  assert.equal(funnel.choicesPerAppearance, null)
  assert.equal(funnel.loadsPerChoice, null)
  assert.deepEqual(funnel.unknown, { searched: 0, appeared: 1, chosen: 1, loaded: 1 })
  const unknownSearch = distributionScore([v2()]).hosts.h1
  assert.equal(unknownSearch.trials.A.funnel.searchesPerRequest, null)
})

test('failures: arrival substitution quarantined; short quantity flagged', () => {
  const approved = {
    totalCents: 1000,
    lines: [
      { key: 'bars', label: 'Bars', qty: 1, size: '6pk', dietLinked: true },
      { key: 'milk', label: 'Milk', qty: 2, size: '2L' },
    ],
  }
  const result = compareShop({
    approved,
    shopSays: {
      chargedCents: 1000,
      lines: [
        { key: 'bars', label: 'Bars', qty: 1, size: '6pk' },
        { key: 'milk', label: 'Milk', qty: 1, size: '2L' },
      ],
    },
    arrived: {
      lines: [
        { key: 'bars', label: 'Other bars', qty: 1, size: '6pk' },
        { key: 'milk', label: 'Milk', qty: 1, size: '2L' },
      ],
    },
  })
  const kinds = result.exception.issues.map((i) => i.kind)
  assert.ok(kinds.includes('diet_substitution'))
  assert.ok(kinds.includes('short_quantity'))
  assert.ok(
    result.uncovered.some((u) => u.key === 'bars' && u.reason === 'diet substitution quarantined'),
  )
})

test('memory-next store: grant and revoke bump the pack revision', () => {
  const store = createSessionStore({ household: 'hh-a', now: () => NOW })
  assert.equal(store.status().revision, 0)
  store.grant('profile')
  assert.equal(store.status().revision, 1)
  store.grant('profile') // already granted: no change, no bump
  assert.equal(store.status().revision, 1)
  store.revoke('profile')
  assert.equal(store.status().revision, 2)
})

test('memory-next review: evidence key binds pack/qty/evidence/group', () => {
  const day = 86400000
  const observation = {
    itemId: 'rice',
    pack: '1kg',
    qty: 1,
    qtyBasis: 'counted',
    source: 'note',
    location: 'pantry',
    confidence: 'high',
    observedAt: NOW - day,
    recordedAt: NOW - day,
    expiresAt: NOW + 6 * day,
    confirmation: 'confirmed',
  }
  const review = (listItems, observations) =>
    buildGroupedReview({ household: 'hh-a', revision: 1, listItems, observations, now: NOW })
  const base = review([{ id: 'rice', pack: '1kg', qty: 1 }], [observation])
  assert.equal(base.items.length, 1)
  for (const variant of [
    review([{ id: 'rice', pack: '1kg', qty: 1 }], [{ ...observation, source: 'photo' }]),
    review([{ id: 'rice', pack: '1kg', qty: 1 }], [{ ...observation, confirmation: 'candidate' }]),
    review([{ id: 'rice', pack: '1kg', qty: 1 }], [{ ...observation, expiresAt: NOW + 7 * day }]),
    review([{ id: 'rice', pack: '1kg', qty: 2 }], [observation]),
    review([{ id: 'rice', pack: '500g', qty: 1 }], [observation]),
  ])
    assert.notEqual(variant.reviewId, base.reviewId)
})

test('ledger: deep clone/freeze and explicit omission severity only', () => {
  const event = {
    type: 'omission_sample',
    sampled_at: '2026-12-29',
    missed: [{ label: 'dinner', severity: 'severe' }],
    should_have_surfaced: ['dinner'],
    owner_confirmed: true,
  }
  const validated = validateLedgerEvent(event)
  assert.ok(Object.isFrozen(validated))
  assert.ok(Object.isFrozen(validated.missed))
  assert.ok(Object.isFrozen(validated.missed[0]))
  event.missed[0].label = 'mutated'
  assert.equal(validated.missed[0].label, 'dinner')

  const omission = (missed, extra = {}) => ({
    type: 'omission_sample',
    sampled_at: '2026-12-29',
    missed,
    should_have_surfaced: ['x'],
    owner_confirmed: true,
    ...extra,
  })
  const unknown = summariseLedger([omission(['severe derailed dinner'])])
  assert.equal(unknown.fat_tail.severe_misses, 0)
  assert.equal(unknown.fat_tail.severity_unknown, 1)
  assert.equal(unknown.fat_tail.verdict, 'severity_unknown_not_rated_by_owner')
  const explicit = summariseLedger([omission([{ label: 'dinner', severity: 'severe' }])])
  assert.equal(explicit.fat_tail.severe_misses, 1)
  assert.equal(explicit.fat_tail.severity_unknown, 0)
  const eventLevel = summariseLedger([omission(['dinner'], { severity: 'severe' })])
  assert.equal(eventLevel.fat_tail.severe_misses, 1)
  const ratedMinor = summariseLedger([omission(['dinner'], { severity: 'non_severe' })])
  assert.equal(ratedMinor.fat_tail.verdict, 'no_severe_miss')
})

test('ledger: consecutive flags need distinct audit times', () => {
  const audit = (at) => ({
    type: 'carrying_audit',
    at,
    stopped_carrying: ['a'],
    started_carrying: ['x'],
  })
  assert.equal(
    summariseLedger([audit('2026-12-28'), audit('2026-12-28')]).carrying.verdict,
    'flag_human_judgement_required_lists_shown',
  )
  assert.equal(
    summariseLedger([audit('2026-12-28'), audit('2026-12-29')]).carrying.verdict,
    'veto_flagged_twice_pause_and_redesign',
  )
})

test('ledger: sensitivity post-hoc unless fully pre-committed; bearer flip both ways', () => {
  const events = [
    { type: 'consequential_catch', kind: 'other', weight: 1, prevented: 'x', person: 'a' },
    { type: 'interruption', timing: 'cooking', bearer: 'a' },
  ]
  // Chosen net is negative (1 - 3); bearer weights make it positive.
  const flip = summariseLedger(events, { bearerWeights: { a: { timing: { cooking: 0.5 } } } })
  assert.equal(flip.sensitivity.bearer_weight_disagreement, true)
  for (const provenance of [
    { committed_before_verdict: true },
    { committed_before_verdict: true, chosen_by: 'unspecified', chosen_at: '2026-12-29' },
    { committed_before_verdict: true, chosen_by: 'owner' },
    { chosen_by: 'owner', chosen_at: '2026-12-29' },
  ]) {
    const s = summariseLedger(events, {
      sensitivityRange: { sets: [{ cooking: 1 }], provenance },
    })
    assert.equal(s.sensitivity.range.pre_committed, false)
  }
  const committed = summariseLedger(events, {
    sensitivityRange: {
      sets: [{ cooking: 1 }],
      provenance: {
        committed_before_verdict: true,
        chosen_by: 'owner',
        committed_at: '2026-12-29',
      },
    },
  })
  assert.equal(committed.sensitivity.range.pre_committed, true)
})

test('ledger: veto resolves per bearer in order; fresh label reopens', () => {
  const label = (bearer) => ({
    type: 'veto_label',
    bearer,
    label: 'resentment',
    labelled_by: bearer,
    source: 'bearer_self_report',
  })
  const withdraw = (bearer) => ({
    type: 'veto_confirmation',
    bearer,
    confirmed_by: bearer,
    decision: 'withdraw',
  })
  const mixed = summariseLedger([label('parent_a'), withdraw('parent_a'), label('parent_b')])
  assert.equal(mixed.carrying.veto.state, 'pause_and_confirm_with_bearer')
  assert.deepEqual(mixed.carrying.veto.state_by_bearer, {
    parent_a: 'veto_withdrawn_by_bearer',
    parent_b: 'pause_and_confirm_with_bearer',
  })
  assert.deepEqual(mixed.carrying.veto.confirm_with, ['parent_b'])
  const reopened = summariseLedger([label('parent_a'), withdraw('parent_a'), label('parent_a')])
  assert.equal(reopened.carrying.veto.state, 'pause_and_confirm_with_bearer')
  assert.equal(reopened.carrying.verdict, 'pause_and_confirm_with_bearer')
})
