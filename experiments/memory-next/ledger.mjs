// MEM-07 memory ledger · basket.memory-ledger.v1
// Synthetic/trial only. may_pay=false. No single composite score:
// turns saved is an engineering metric for comparing capture designs,
// never the objective or a pilot success criterion.
export const LEDGER_SCHEMA = 'basket.memory-ledger.v1'
export const TIMING_WEIGHTS = Object.freeze({
  cooking: 3,
  work: 2,
  evening: 2,
  weekend_morning: 1,
  other: 1,
})
// Weights are labelled defaults, not constants. Provenance names who
// chose them and when; unweighted counts always ride alongside.
export const DEFAULT_WEIGHTS = Object.freeze({
  timing: TIMING_WEIGHTS,
  provenance: Object.freeze({
    chosen_by: 'basket_default',
    chosen_at: '2026-12-28',
    label: 'labelled_default_not_constant',
  }),
})
const VETO_LABELS = ['resentment', 'monitoring', 'feeding_memory']
// MEM-09: the sensitivity range is itself a judgement (meta-weights).
// Its provenance and pre-commitment timing ride with every verdict;
// a range chosen after seeing the verdict is negotiation, not a check.
export const EQUAL_WEIGHTS = Object.freeze({
  cooking: 1,
  work: 1,
  evening: 1,
  weekend_morning: 1,
  other: 1,
})
export const DEFAULT_SENSITIVITY_RANGE = Object.freeze({
  sets: Object.freeze([
    { cooking: 2, work: 1, evening: 1, weekend_morning: 1, other: 1 },
    { cooking: 5, work: 3, evening: 3, weekend_morning: 0.5, other: 1 },
    { cooking: 1, work: 1, evening: 1, weekend_morning: 2, other: 1 },
  ]),
  provenance: Object.freeze({
    chosen_by: 'basket_default',
    chosen_at: '2026-12-29',
    committed_before_verdict: true,
    label: 'labelled_default_range_not_constant',
  }),
})
const KINDS = {
  consequential_catch: ['kind', 'weight', 'prevented', 'evidence', 'person'],
  omission_sample: ['sampled_at', 'missed', 'should_have_surfaced', 'owner_confirmed', 'severity'],
  interruption: ['timing', 'bearer', 'prompted_by'],
  capture_labour: ['person', 'mode', 'items', 'turns'],
  benefit_by_person: ['person', 'catches_weighted'],
  correction_labour: ['person', 'kind', 'turns'],
  carrying_audit: ['stopped_carrying', 'started_carrying', 'at'],
  // Bearer-only: only the person bearing it may label resentment /
  // monitoring / feeding-the-memory. Never inferred from tone,
  // frequency or sentiment; source must be bearer self-report.
  veto_label: ['bearer', 'label', 'labelled_by', 'source', 'at', 'note'],
  veto_confirmation: ['bearer', 'confirmed_by', 'decision', 'at'],
  provenance_review: ['reviewer', 'at', 'scope', 'outcome'],
}
const FORBIDDEN =
  /payment|card|address|image|child|health|allerg|inferred|may_pay|authority|approval|tolerance/i
const bad = (m) => {
  throw new Error(`invalid_ledger_event: ${m}`)
}
const person = (v) => {
  if (typeof v !== 'string' || !/^[a-z0-9][a-z0-9_-]{0,31}$/i.test(v))
    bad('person must be an owner-supplied role id')
  return v
}
const num = (v, lo, hi, name) => {
  if (typeof v !== 'number' || !Number.isFinite(v) || v < lo || v > hi) bad(`${name} out of range`)
  return v
}
// Deep clone + deep freeze: a validated event can never be mutated
// through a nested array/object the caller still holds (or vice versa).
function deepFreezeClone(value) {
  if (Array.isArray(value)) return Object.freeze(value.map(deepFreezeClone))
  if (value && typeof value === 'object')
    return Object.freeze(
      Object.fromEntries(Object.entries(value).map(([k, v]) => [k, deepFreezeClone(v)])),
    )
  return value
}
export function validateLedgerEvent(e) {
  if (!e || typeof e !== 'object' || Array.isArray(e)) bad('not an object')
  const allowed = KINDS[e.type]
  if (!allowed) bad(`unknown type ${e.type}`)
  for (const k of Object.keys(e)) {
    if (k === 'type') continue
    if (FORBIDDEN.test(k)) bad(`forbidden field ${k}`)
    if (!allowed.includes(k)) bad(`unknown field ${k}`)
  }
  if (e.type === 'consequential_catch') {
    if (!['derailed_dinner', 'wasted_duplicate', 'stockout_mattered', 'other'].includes(e.kind))
      bad('catch kind')
    num(e.weight, 1, 3, 'weight')
    person(e.person)
    if (typeof e.prevented !== 'string' || !e.prevented) bad('prevented')
  }
  if (e.type === 'omission_sample') {
    if (typeof e.owner_confirmed !== 'boolean') bad('owner_confirmed')
    if (!Array.isArray(e.missed) || !Array.isArray(e.should_have_surfaced)) bad('omission lists')
    // Severity is explicit only: a missed item is a plain label (severity
    // unknown) or {label, severity}; the event may carry one severity
    // for items without their own. Severity is never inferred from text.
    if (e.severity !== undefined && typeof e.severity !== 'string') bad('omission severity')
    for (const m of e.missed) {
      if (typeof m === 'string') {
        if (!m) bad('missed label')
      } else if (m && typeof m === 'object' && !Array.isArray(m)) {
        if (Object.keys(m).some((k) => !['label', 'severity'].includes(k)))
          bad('missed item fields')
        if (typeof m.label !== 'string' || !m.label) bad('missed label')
        if (m.severity !== undefined && typeof m.severity !== 'string') bad('missed severity')
      } else bad('missed item')
    }
  }
  if (e.type === 'interruption') {
    if (!(e.timing in TIMING_WEIGHTS)) bad('timing')
    person(e.bearer)
  }
  if (e.type === 'capture_labour') {
    person(e.person)
    if (!['free_existing', 'bundled', 'per_item'].includes(e.mode)) bad('capture mode')
    num(e.items, 0, 10000, 'items')
    num(e.turns, 0, 10000, 'turns')
  }
  if (e.type === 'benefit_by_person') {
    person(e.person)
    num(e.catches_weighted, 0, 10000, 'catches_weighted')
  }
  if (e.type === 'correction_labour') {
    person(e.person)
    if (!['fix', 'override', 'argue'].includes(e.kind)) bad('correction kind')
    num(e.turns, 0, 10000, 'turns')
  }
  if (e.type === 'carrying_audit') {
    if (!Array.isArray(e.stopped_carrying) || !Array.isArray(e.started_carrying))
      bad('carrying lists')
  }
  if (e.type === 'veto_label') {
    person(e.bearer)
    person(e.labelled_by)
    if (!VETO_LABELS.includes(e.label)) bad('veto label')
    if (e.labelled_by !== e.bearer) bad('veto label must be applied by the bearer only')
    if (e.source !== 'bearer_self_report')
      bad('veto label must be bearer self-report, never inferred')
    if (e.note !== undefined && typeof e.note !== 'string') bad('veto note')
  }
  if (e.type === 'veto_confirmation') {
    person(e.bearer)
    person(e.confirmed_by)
    if (e.confirmed_by !== e.bearer) bad('veto confirmation must come from the bearer only')
    if (!['confirm', 'withdraw'].includes(e.decision)) bad('veto decision')
  }
  if (e.type === 'provenance_review') {
    person(e.reviewer)
    if (
      !Array.isArray(e.scope) ||
      !e.scope.length ||
      e.scope.some((x) => !['weights', 'sensitivity_range'].includes(x))
    )
      bad('provenance review scope')
    if (!['agreed', 'disagreed', 'changed'].includes(e.outcome)) bad('provenance review outcome')
  }
  return deepFreezeClone(e)
}
export function createLedger() {
  const events = []
  return {
    schema: LEDGER_SCHEMA,
    may_pay: false,
    record(e) {
      events.push(validateLedgerEvent(e))
      return events.length
    },
    events: () => [...events],
    summarise: (opts = {}) => summariseLedger(events, opts),
  }
}
const timingSet = (partial, name) => {
  const w = { ...TIMING_WEIGHTS, ...(partial || {}) }
  for (const [k, v] of Object.entries(w)) num(v, 0.5, 5, `${name}_${k}`)
  return w
}
export function summariseLedger(
  events,
  {
    turnsSaved = null,
    weights = DEFAULT_WEIGHTS,
    sensitivityRange = null,
    bearerWeights = {},
    verdictSeenAt = null,
  } = {},
) {
  const timingW = { ...TIMING_WEIGHTS, ...(weights.timing || {}) }
  for (const [k, v] of Object.entries(timingW)) num(v, 0.5, 5, `weight_${k}`)
  const provenance = weights.provenance || {
    chosen_by: 'unspecified',
    chosen_at: null,
    label: 'labelled_default_not_constant',
  }
  const ev = events.map(validateLedgerEvent)
  const by = (t) => ev.filter((e) => e.type === t)
  const catches = by('consequential_catch')
  const weightedCatches = catches.reduce((s, e) => s + e.weight, 0)
  const omissions = by('omission_sample').filter((e) => e.owner_confirmed)
  const missed = omissions.reduce((s, e) => s + e.missed.length, 0)
  const should = omissions.reduce((s, e) => s + e.should_have_surfaced.length, 0)
  const interruptions = by('interruption')
  const weightedInterruptions = interruptions.reduce((s, e) => s + timingW[e.timing], 0)
  const capture = {},
    benefit = {},
    correction = {}
  for (const e of by('capture_labour')) capture[e.person] = (capture[e.person] || 0) + e.turns
  for (const e of catches) benefit[e.person] = (benefit[e.person] || 0) + e.weight
  for (const e of by('benefit_by_person'))
    benefit[e.person] = (benefit[e.person] || 0) + e.catches_weighted
  for (const e of by('correction_labour'))
    correction[e.person] = (correction[e.person] || 0) + e.turns
  const people = [
    ...new Set([...Object.keys(capture), ...Object.keys(benefit), ...Object.keys(correction)]),
  ].sort()
  const perPerson = Object.fromEntries(
    people.map((p) => [
      p,
      {
        capture_turns: capture[p] || 0,
        benefit_weighted: benefit[p] || 0,
        correction_turns: correction[p] || 0,
      },
    ]),
  )
  // Transfer: one person bears capture while benefit lands elsewhere.
  const totalCapture = Object.values(capture).reduce((s, v) => s + v, 0)
  const totalBenefit = Object.values(benefit).reduce((s, v) => s + v, 0)
  const transferFlag = people.some(
    (p) =>
      totalCapture > 0 &&
      (capture[p] || 0) / totalCapture > 0.6 &&
      totalBenefit > 0 &&
      (benefit[p] || 0) / totalBenefit < 0.4,
  )
  // Fat tail: severity cannot be volume-cancelled. A weight-3 failure
  // (missed consequential item in omission sample, owner-confirmed)
  // or weight-3 catch asymmetry is reported separately; many weight-1
  // catches never offset a severe miss.
  // Explicit severity only: {label, severity: 'severe'} items, or an
  // event-level severity applying to items without their own. A label
  // that merely sounds severe is severity-unknown, never rated for the
  // owner by inference.
  const KNOWN_SEVERITIES = ['severe', 'non_severe', 'not_severe', 'minor', 'moderate']
  let severeMisses = 0
  let severityUnknown = 0
  for (const e of omissions)
    for (const m of e.missed) {
      const severity = (m && typeof m === 'object' ? m.severity : undefined) ?? e.severity
      if (severity === 'severe') severeMisses++
      else if (!KNOWN_SEVERITIES.includes(severity)) severityUnknown++
    }
  const fatTail = {
    severe_misses: severeMisses,
    severity_unknown: severityUnknown,
    weight3_catches: catches.filter((e) => e.weight === 3).length,
    weight1_catches: catches.filter((e) => e.weight === 1).length,
    volume_cancels_severity: false,
    verdict:
      severeMisses > 0
        ? 'severe_miss_present_not_offset_by_volume'
        : severityUnknown > 0
          ? 'severity_unknown_not_rated_by_owner'
          : 'no_severe_miss',
  }
  // Sensitivity (MEM-09 meta-weights): anchors always include equal
  // weights ("turns are turns" is a position a household member may
  // hold) and each bearer's own weights. Disagreement between bearers
  // is data: a sign flip under the bearer's weights is the transfer
  // flag, not noise. The plausible range carries provenance; a range
  // committed after the verdict was seen is flagged negotiation.
  const range = sensitivityRange || DEFAULT_SENSITIVITY_RANGE
  const rangeProvenance = range.provenance || {
    chosen_by: 'unspecified',
    chosen_at: null,
    committed_before_verdict: false,
    label: 'range_provenance_unspecified',
  }
  const committedAt = rangeProvenance.committed_at || rangeProvenance.chosen_at || null
  // Pre-committed only when all three are explicit: committed before the
  // verdict, a named chooser, and a commitment time. Anything missing
  // is post-hoc negotiation, not a sensitivity check.
  const postHoc =
    !(
      rangeProvenance.committed_before_verdict === true &&
      rangeProvenance.chosen_by &&
      rangeProvenance.chosen_by !== 'unspecified' &&
      committedAt
    ) ||
    (verdictSeenAt && committedAt && String(committedAt) > String(verdictSeenAt))
  const net = (w) => weightedCatches - interruptions.reduce((sum, e) => sum + w[e.timing], 0)
  const anchors = [
    { name: 'chosen_weights', net: net(timingW) },
    { name: 'equal_weights', net: net(EQUAL_WEIGHTS) },
  ]
  const bearerNets = {}
  for (const [who, bw] of Object.entries(bearerWeights || {})) {
    person(who)
    const w = timingSet(bw.timing || bw, `bearer_${who}`)
    bearerNets[who] = net(w)
    anchors.push({
      name: `bearer_weights:${who}`,
      net: bearerNets[who],
      provenance: bw.provenance || { chosen_by: who, chosen_at: null },
    })
  }
  const rangeSets = (range.sets || []).map((set, i) => timingSet(set, `range_${i}`))
  const rangeNets = rangeSets.map(net)
  const nets = [...anchors.map((a) => a.net), ...rangeNets]
  const bearerValues = Object.values(bearerNets)
  const chosenNet = net(timingW)
  const bearerFlip =
    bearerValues.length > 0 &&
    ((chosenNet >= 0 && bearerValues.some((n) => n < 0)) ||
      (chosenNet <= 0 && bearerValues.some((n) => n > 0)))
  const sensitivity = {
    anchors,
    bearer_nets: bearerNets,
    nets_under_plausible_weights: nets,
    range: {
      sets: rangeSets,
      provenance: rangeProvenance,
      committed_at: committedAt,
      pre_committed: !postHoc,
      timing_verdict: postHoc
        ? 'post_hoc_range_negotiation_not_a_sensitivity_check'
        : 'range_committed_before_verdict',
    },
    bearer_weight_disagreement: bearerFlip,
    transfer_flag: bearerFlip,
    verdict: postHoc
      ? 'post_hoc_range_negotiation_not_a_sensitivity_check'
      : nets.some((n) => n > 0) && nets.some((n) => n < 0)
        ? 'too_close_to_call_on_these_weights'
        : 'stable_under_plausible_weights',
    // "Too close" firing often is information (marginal value or real
    // household disagreement), never a failure to tune away.
    too_close_is_information: true,
  }
  const audits = by('carrying_audit')
  const last = audits[audits.length - 1] || null
  const flag = (a) =>
    a && a.started_carrying.length >= a.stopped_carrying.length && a.started_carrying.length > 0
  const consecutiveFlags =
    audits.length >= 2 &&
    flag(audits[audits.length - 1]) &&
    flag(audits[audits.length - 2]) &&
    audits[audits.length - 1].at != null &&
    audits[audits.length - 2].at != null &&
    audits[audits.length - 1].at !== audits[audits.length - 2].at
  // MEM-09 bearer-only veto: started-carrying text alone never labels
  // resentment/monitoring (that would be inference). Only a bearer
  // self-report veto_label counts, and it means pause-and-confirm with
  // that bearer, not an automatic kill. Label content stays private
  // to the bearer; the household sees a pause flag only.
  const vetoLabels = by('veto_label')
  // Resolved per bearer, in event order: one bearer's withdrawal never
  // clears another's label, and a fresh label reopens that bearer's
  // pause even after an earlier withdrawal or confirmation.
  const stateByBearer = {}
  for (const e of ev) {
    if (e.type === 'veto_label') stateByBearer[e.bearer] = 'pause_and_confirm_with_bearer'
    else if (e.type === 'veto_confirmation' && e.bearer in stateByBearer)
      stateByBearer[e.bearer] =
        e.decision === 'confirm'
          ? 'veto_confirmed_by_bearer_pause_and_redesign'
          : 'veto_withdrawn_by_bearer'
  }
  const bearerStates = Object.values(stateByBearer)
  const vetoState = bearerStates.includes('pause_and_confirm_with_bearer')
    ? 'pause_and_confirm_with_bearer'
    : bearerStates.includes('veto_confirmed_by_bearer_pause_and_redesign')
      ? 'veto_confirmed_by_bearer_pause_and_redesign'
      : 'veto_withdrawn_by_bearer'
  const veto = vetoLabels.length
    ? {
        labels: vetoLabels.map((e) => ({
          bearer: e.bearer,
          label: e.label,
          at: e.at || null,
          content_private_to_bearer: true,
        })),
        household_visible: 'pause_flag_only',
        state: vetoState,
        state_by_bearer: stateByBearer,
        confirm_with: Object.keys(stateByBearer).filter(
          (b) => stateByBearer[b] === 'pause_and_confirm_with_bearer',
        ),
        automatic_kill: false,
      }
    : null
  const carrying = last
    ? {
        stopped: last.stopped_carrying.length,
        started: last.started_carrying.length,
        stopped_list: [...last.stopped_carrying],
        started_list: [...last.started_carrying],
        // No inferred immediate-veto items from audit text (MEM-09).
        immediate_veto_items: [],
        veto,
        verdict:
          veto && veto.state !== 'veto_withdrawn_by_bearer'
            ? veto.state
            : consecutiveFlags
              ? 'veto_flagged_twice_pause_and_redesign'
              : flag(last)
                ? 'flag_human_judgement_required_lists_shown'
                : 'stopped_carrying_ahead',
      }
    : veto
      ? { veto, verdict: veto.state }
      : null
  // Provenance review moment: provenance nobody reads or may disagree
  // with is theatre. Surface whether weights + range were reviewed.
  const reviews = by('provenance_review')
  const lastReview = reviews[reviews.length - 1] || null
  const reviewedScopes = new Set(reviews.flatMap((r) => r.scope))
  const provenanceReview = {
    status:
      reviewedScopes.has('weights') && reviewedScopes.has('sensitivity_range')
        ? 'reviewed'
        : 'review_due_provenance_not_yet_read_and_disagreeable',
    last_review: lastReview
      ? {
          reviewer: lastReview.reviewer,
          at: lastReview.at || null,
          scope: [...lastReview.scope],
          outcome: lastReview.outcome,
        }
      : null,
    disagreement_recorded: reviews.some((r) => r.outcome === 'disagreed'),
    prompt:
      'Read who chose the weights and the sensitivity range, ' +
      'when, and whether the range was committed before the verdict; ' +
      'record agreed / disagreed / changed.',
  }
  return {
    schema: LEDGER_SCHEMA,
    may_pay: false,
    weighted_catches: weightedCatches,
    catches: catches.length,
    unweighted: {
      catches: catches.length,
      interruptions: interruptions.length,
      correction_turns: Object.values(correction).reduce((a, v) => a + v, 0),
    },
    weights: { timing: timingW, provenance },
    fat_tail: fatTail,
    sensitivity,
    omission: {
      samples: omissions.length,
      missed,
      should_have_surfaced: should,
      rate: should ? missed / should : null,
    },
    weighted_interruptions: weightedInterruptions,
    interruptions: interruptions.length,
    per_person: perPerson,
    transfer_flag: transferFlag || bearerFlip,
    transfer_reasons: [
      ...(transferFlag ? ['capture_benefit_split'] : []),
      ...(bearerFlip ? ['bearer_weight_flip'] : []),
    ],
    provenance_review: provenanceReview,
    correction_turns: Object.values(correction).reduce((s, v) => s + v, 0),
    carrying,
    turns_saved:
      turnsSaved === null
        ? null
        : { value: turnsSaved, label: 'engineering_only', pilot_success_criterion: false },
    // Deliberately no composite score.
  }
}
export const syntheticLedgerExample = () =>
  summariseLedger(
    [
      {
        type: 'consequential_catch',
        kind: 'derailed_dinner',
        weight: 3,
        prevented: 'olive oil stockout before dinner',
        evidence: 'synthetic',
        person: 'parent_b',
      },
      {
        type: 'consequential_catch',
        kind: 'wasted_duplicate',
        weight: 1,
        prevented: 'duplicate rice',
        evidence: 'synthetic',
        person: 'parent_b',
      },
      {
        type: 'omission_sample',
        sampled_at: '2026-12-28',
        missed: ['tariff'],
        should_have_surfaced: ['tariff', 'olive oil'],
        owner_confirmed: true,
      },
      { type: 'interruption', timing: 'cooking', bearer: 'parent_a', prompted_by: 'stock review' },
      {
        type: 'interruption',
        timing: 'weekend_morning',
        bearer: 'parent_a',
        prompted_by: 'grouped review',
      },
      { type: 'capture_labour', person: 'parent_a', mode: 'per_item', items: 14, turns: 14 },
      { type: 'correction_labour', person: 'parent_a', kind: 'fix', turns: 2 },
      {
        type: 'carrying_audit',
        at: '2026-12-28',
        stopped_carrying: ['olive oil'],
        started_carrying: [],
      },
    ],
    { turnsSaved: 170 },
  )
