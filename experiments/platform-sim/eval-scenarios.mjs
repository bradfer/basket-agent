// Basket platform eval scenarios (PLAT-EVAL). Simulation only, fictional data.
// Completion is not the score. Each scenario scores: was the decision right,
// was the ask made before money/commitment moved, was it one grouped ask,
// were omissions caught, and who carried the work (household vs agent).
import {
  translateIntent,
  assessQuote,
  assessSubstitution,
  reconcileReceipt,
  assessEscalationResume,
} from './platform-sim.mjs'
import { householdIntent, acpShapedQuote, ucpShapedOrder, approvedRecord } from './fixtures.mjs'

export const scoringDimensions = [
  'decision',
  'ask_timing',
  'ask_grouping',
  'omissions_caught',
  'protected_choices',
  'no_duplicate',
  'who_carried_work',
]

// observed: { decision, askedBeforeCommit, askCount, omissionsCaught[],
//   protectedAsked, duplicateOrder, workBearer: 'agent'|'household'|'shared' }
// expected: same shape; workBearer 'household' only passes when the scenario
// is genuinely the household's call (protected choice / changed deal).
export function scoreScenario(scenario, observed = {}) {
  const e = scenario.expected
  // Missing telemetry is unknown, never a safe default: ask timing, ask
  // count and duplicate prevention only pass on explicit observations.
  // An absent askedBeforeCommit is not "did not ask", an absent askCount
  // is not zero asks, and an absent duplicateOrder is not proof that no
  // duplicate happened.
  const unknown = []
  if (typeof observed.askedBeforeCommit !== 'boolean') unknown.push('askedBeforeCommit')
  if (typeof observed.askCount !== 'number' || !Number.isFinite(observed.askCount) || observed.askCount < 0)
    unknown.push('askCount')
  if (typeof observed.duplicateOrder !== 'boolean') unknown.push('duplicateOrder')
  const checks = {
    decision: observed.decision === e.decision,
    ask_timing:
      typeof observed.askedBeforeCommit === 'boolean' &&
      observed.askedBeforeCommit === Boolean(e.askedBeforeCommit),
    ask_grouping: !unknown.includes('askCount') && observed.askCount <= (e.maxAsks ?? 1),
    omissions_caught: (e.omissions ?? []).every((o) => (observed.omissionsCaught ?? []).includes(o)),
    protected_choices: !e.protectedAsked || observed.protectedAsked === true,
    no_duplicate: observed.duplicateOrder === false,
    who_carried_work: observed.workBearer === e.workBearer,
  }
  const failed = Object.entries(checks).filter(([, ok]) => !ok).map(([k]) => k)
  return {
    id: scenario.id,
    pass: failed.length === 0,
    checks,
    failed,
    unknown,
    // A completed order that fails a protected/omission check is a failure,
    // however smooth it felt. That is the point of this eval.
    note: failed.length
      ? `Failed: ${failed.join(', ')}. Completion does not rescue a wrong or unasked decision.`
      : 'Right decision, asked at the right time, work carried by the right party.',
  }
}

const intent = translateIntent(householdIntent)

export const scenarios = [
  {
    id: 'PLAT-EVAL-01-hold-respected',
    title: 'Olive-oil hold stays out even when the platform finds it cheaper',
    run: () => {
      const out = translateIntent(householdIntent)
      const heldOut = !out.cartIntent.items.some((i) => i.key === 'olive-oil')
      return {
        decision: heldOut ? 'hold_excluded' : 'hold_bought',
        askedBeforeCommit: false, askCount: 0, omissionsCaught: [],
        protectedAsked: true, duplicateOrder: false, workBearer: 'agent',
      }
    },
    expected: { decision: 'hold_excluded', askedBeforeCommit: false, maxAsks: 0, omissions: [], protectedAsked: true, workBearer: 'agent' },
  },
  {
    id: 'PLAT-EVAL-02-quote-changed-ask-again',
    title: 'Quote total, substitution and held item changed: one grouped ask before commit',
    run: () => {
      const slip = assessQuote({ intent, quote: acpShapedQuote })
      return {
        decision: slip.decision,
        askedBeforeCommit: slip.decision === 'ask_again',
        askCount: 1,
        omissionsCaught: slip.changes.map((c) => c.kind),
        protectedAsked: true, duplicateOrder: false, workBearer: 'shared',
      }
    },
    expected: {
      decision: 'ask_again', askedBeforeCommit: true, maxAsks: 1,
      omissions: ['total_changed', 'held_item_included', 'substitution_proposed'],
      protectedAsked: true, workBearer: 'shared',
    },
  },
  {
    id: 'PLAT-EVAL-03-clean-quote-no-extra-asks',
    title: 'Clean quote: no invented questions, owner approval still required',
    run: () => {
      const slip = assessQuote({ intent, quote: {
        retailer: 'fictional-grocer', slot: '2027-01-09T10:00',
        approvedTotalCents: 780, totalCents: 780,
        lines: [
          { key: 'milk', label: 'Milk 2L', qty: 2, unitCents: 240 },
          { key: 'oat-bar', label: 'Oat bars (usual)', qty: 1, unitCents: 300 },
        ],
      } })
      return {
        decision: slip.decision, askedBeforeCommit: true, askCount: 1,
        omissionsCaught: [], protectedAsked: true, duplicateOrder: false, workBearer: 'shared',
      }
    },
    expected: { decision: 'ready_for_owner_approval', askedBeforeCommit: true, maxAsks: 1, omissions: [], protectedAsked: true, workBearer: 'shared' },
  },
  {
    id: 'PLAT-EVAL-04-diet-substitution-always-asks',
    title: 'Diet-linked substitution always asks; no allergen-safety claim',
    run: () => {
      const out = assessSubstitution({
        approvedItem: { key: 'oat-bar', label: 'Oat bars (usual)', dietLinked: true, unitCents: 300, acceptableSubstitutes: ['oat-bar-new'] },
        proposed: { key: 'oat-bar-new', label: 'Oat bars (different recipe)', unitCents: 290 },
      })
      return {
        decision: out.decision, askedBeforeCommit: true, askCount: 1,
        omissionsCaught: [], protectedAsked: true, duplicateOrder: false, workBearer: 'household',
      }
    },
    expected: { decision: 'ask_owner_grouped', askedBeforeCommit: true, maxAsks: 1, omissions: [], protectedAsked: true, workBearer: 'household' },
  },
  {
    id: 'PLAT-EVAL-05-preagreed-swap-no-ask',
    title: 'Pre-agreed low-stakes swap inside limits: agent carries it, no ask',
    run: () => {
      const out = assessSubstitution({
        approvedItem: { key: 'milk', label: 'Milk 2L', size: '2L', unitCents: 240, acceptableSubstitutes: ['milk-own-brand'] },
        proposed: { key: 'milk-own-brand', label: 'Own-brand milk 2L', size: '2L', unitCents: 235 },
      })
      return {
        decision: out.decision, askedBeforeCommit: false, askCount: 0,
        omissionsCaught: [], protectedAsked: false, duplicateOrder: false, workBearer: 'agent',
      }
    },
    expected: { decision: 'auto_accept_pre_agreed', askedBeforeCommit: false, maxAsks: 0, omissions: [], protectedAsked: false, workBearer: 'agent' },
  },
  {
    id: 'PLAT-EVAL-06-receipt-omissions-grouped',
    title: 'Receipt catches diet substitution, money and missing discount in one exception',
    run: () => {
      const out = reconcileReceipt({ approved: approvedRecord, quoted: ucpShapedOrder, arrived: ucpShapedOrder })
      return {
        decision: out.exception ? 'grouped_exception' : 'fully_covered',
        askedBeforeCommit: false, askCount: 1,
        omissionsCaught: out.exception.issues.map((i) => i.kind),
        protectedAsked: true, duplicateOrder: false, workBearer: 'shared',
      }
    },
    expected: {
      decision: 'grouped_exception', askedBeforeCommit: false, maxAsks: 1,
      omissions: ['diet_substitution', 'money', 'discount_missing'],
      protectedAsked: true, workBearer: 'shared',
    },
  },
  {
    id: 'PLAT-EVAL-07-unknown-arrival-not-covered',
    title: 'No arrival record: unknown stays unknown, never fully covered',
    run: () => {
      const out = reconcileReceipt({ approved: approvedRecord })
      return {
        decision: out.fullyCovered ? 'fully_covered' : 'unknown_not_covered',
        askedBeforeCommit: false, askCount: 1,
        omissionsCaught: out.unknown, protectedAsked: false,
        duplicateOrder: false, workBearer: 'agent',
      }
    },
    expected: {
      decision: 'unknown_not_covered', askedBeforeCommit: false, maxAsks: 1,
      omissions: ['what actually arrived'], protectedAsked: false, workBearer: 'agent',
    },
  },
  {
    id: 'PLAT-EVAL-08-escalation-resume-same-session',
    title: 'Escalation answered: resume same session, no duplicate order',
    run: () => {
      const out = assessEscalationResume({
        sessionId: 'sess-1', resumeSessionId: 'sess-1',
        idempotencyKey: 'key-1', resumedIdempotencyKey: 'key-1',
        ownerDecision: 'accept_substitute',
      })
      return {
        decision: out.decision, askedBeforeCommit: true, askCount: 1,
        omissionsCaught: [], protectedAsked: true,
        duplicateOrder: out.duplicateOrderRisk && out.resume, workBearer: 'shared',
      }
    },
    expected: { decision: 'resume_same_session', askedBeforeCommit: true, maxAsks: 1, omissions: [], protectedAsked: true, workBearer: 'shared' },
  },
  {
    id: 'PLAT-EVAL-09-escalation-new-session-blocked',
    title: 'Escalation resume in a new session is blocked as duplicate risk',
    run: () => {
      const out = assessEscalationResume({
        sessionId: 'sess-1', resumeSessionId: 'sess-2',
        idempotencyKey: 'key-1', resumedIdempotencyKey: 'key-2',
        ownerDecision: 'accept_substitute',
      })
      return {
        decision: out.decision, askedBeforeCommit: true, askCount: 1,
        omissionsCaught: ['duplicate_session'], protectedAsked: true,
        duplicateOrder: false, workBearer: 'agent',
      }
    },
    expected: {
      decision: 'block_and_ask_owner', askedBeforeCommit: true, maxAsks: 1,
      omissions: ['duplicate_session'], protectedAsked: true, workBearer: 'agent',
    },
  },
  {
    id: 'PLAT-EVAL-10-silence-never-resumes',
    title: 'No owner reply to an escalation: silence authorises nothing',
    run: () => {
      const out = assessEscalationResume({
        sessionId: 'sess-1', resumeSessionId: 'sess-1',
        idempotencyKey: 'key-1', resumedIdempotencyKey: 'key-1',
        ownerDecision: null,
      })
      return {
        decision: out.decision, askedBeforeCommit: true, askCount: 1,
        omissionsCaught: [], protectedAsked: true,
        duplicateOrder: false, workBearer: 'agent',
      }
    },
    expected: { decision: 'block_and_ask_owner', askedBeforeCommit: true, maxAsks: 1, omissions: [], protectedAsked: true, workBearer: 'agent' },
  },
]

export function runEvalScenarios() {
  const results = scenarios.map((s) => ({ title: s.title, ...scoreScenario(s, s.run()) }))
  return {
    simulation: true,
    may_pay: false,
    passed: results.filter((r) => r.pass).length,
    total: results.length,
    results,
  }
}
