// MEM-07 memory ledger · basket.memory-ledger.v1
// Synthetic/trial only. may_pay=false. No single composite score:
// turns saved is an engineering metric for comparing capture designs,
// never the objective or a pilot success criterion.
export const LEDGER_SCHEMA = 'basket.memory-ledger.v1'
export const TIMING_WEIGHTS = Object.freeze({
  cooking: 3, work: 2, evening: 2, weekend_morning: 1, other: 1,
})
// Weights are labelled defaults, not constants. Provenance names who
// chose them and when; unweighted counts always ride alongside.
export const DEFAULT_WEIGHTS = Object.freeze({
  timing: TIMING_WEIGHTS,
  provenance: Object.freeze({chosen_by: 'basket_default',
    chosen_at: '2026-12-28', label: 'labelled_default_not_constant'}),
})
const IMMEDIATE_VETO = /resentment|monitoring|feed(ing)? (the )?memory/i
const KINDS = {
  consequential_catch: ['kind', 'weight', 'prevented', 'evidence', 'person'],
  omission_sample: ['sampled_at', 'missed', 'should_have_surfaced',
    'owner_confirmed'],
  interruption: ['timing', 'bearer', 'prompted_by'],
  capture_labour: ['person', 'mode', 'items', 'turns'],
  benefit_by_person: ['person', 'catches_weighted'],
  correction_labour: ['person', 'kind', 'turns'],
  carrying_audit: ['stopped_carrying', 'started_carrying', 'at'],
}
const FORBIDDEN = /payment|card|address|image|child|health|allerg|inferred|may_pay|authority|approval|tolerance/i
const bad = m => { throw new Error(`invalid_ledger_event: ${m}`) }
const person = v => {
  if (typeof v !== 'string' || !/^[a-z0-9][a-z0-9_-]{0,31}$/i.test(v))
    bad('person must be an owner-supplied role id')
  return v
}
const num = (v, lo, hi, name) => {
  if (typeof v !== 'number' || !Number.isFinite(v) || v < lo || v > hi)
    bad(`${name} out of range`)
  return v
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
    if (!['derailed_dinner', 'wasted_duplicate', 'stockout_mattered',
      'other'].includes(e.kind)) bad('catch kind')
    num(e.weight, 1, 3, 'weight'); person(e.person)
    if (typeof e.prevented !== 'string' || !e.prevented) bad('prevented')
  }
  if (e.type === 'omission_sample') {
    if (typeof e.owner_confirmed !== 'boolean') bad('owner_confirmed')
    if (!Array.isArray(e.missed) || !Array.isArray(e.should_have_surfaced))
      bad('omission lists')
  }
  if (e.type === 'interruption') {
    if (!(e.timing in TIMING_WEIGHTS)) bad('timing')
    person(e.bearer)
  }
  if (e.type === 'capture_labour') {
    person(e.person)
    if (!['free_existing', 'bundled', 'per_item'].includes(e.mode))
      bad('capture mode')
    num(e.items, 0, 10000, 'items'); num(e.turns, 0, 10000, 'turns')
  }
  if (e.type === 'benefit_by_person') {
    person(e.person); num(e.catches_weighted, 0, 10000, 'catches_weighted')
  }
  if (e.type === 'correction_labour') {
    person(e.person)
    if (!['fix', 'override', 'argue'].includes(e.kind)) bad('correction kind')
    num(e.turns, 0, 10000, 'turns')
  }
  if (e.type === 'carrying_audit') {
    if (!Array.isArray(e.stopped_carrying) ||
        !Array.isArray(e.started_carrying)) bad('carrying lists')
  }
  return Object.freeze({...e})
}
export function createLedger() {
  const events = []
  return {
    schema: LEDGER_SCHEMA, may_pay: false,
    record(e) { events.push(validateLedgerEvent(e)); return events.length },
    events: () => [...events],
    summarise: (opts = {}) => summariseLedger(events, opts),
  }
}
export function summariseLedger(events, {turnsSaved = null,
  weights = DEFAULT_WEIGHTS} = {}) {
  const timingW = {...TIMING_WEIGHTS, ...(weights.timing || {})}
  for (const [k, v] of Object.entries(timingW)) num(v, 0.5, 5, `weight_${k}`)
  const provenance = weights.provenance ||
    {chosen_by: 'unspecified', chosen_at: null,
     label: 'labelled_default_not_constant'}
  const ev = events.map(validateLedgerEvent)
  const by = t => ev.filter(e => e.type === t)
  const catches = by('consequential_catch')
  const weightedCatches = catches.reduce((s, e) => s + e.weight, 0)
  const omissions = by('omission_sample').filter(e => e.owner_confirmed)
  const missed = omissions.reduce((s, e) => s + e.missed.length, 0)
  const should = omissions.reduce(
    (s, e) => s + e.should_have_surfaced.length, 0)
  const interruptions = by('interruption')
  const weightedInterruptions = interruptions.reduce(
    (s, e) => s + timingW[e.timing], 0)
  const capture = {}, benefit = {}, correction = {}
  for (const e of by('capture_labour'))
    capture[e.person] = (capture[e.person] || 0) + e.turns
  for (const e of catches)
    benefit[e.person] = (benefit[e.person] || 0) + e.weight
  for (const e of by('benefit_by_person'))
    benefit[e.person] = (benefit[e.person] || 0) + e.catches_weighted
  for (const e of by('correction_labour'))
    correction[e.person] = (correction[e.person] || 0) + e.turns
  const people = [...new Set([...Object.keys(capture),
    ...Object.keys(benefit), ...Object.keys(correction)])].sort()
  const perPerson = Object.fromEntries(people.map(p => [p, {
    capture_turns: capture[p] || 0,
    benefit_weighted: benefit[p] || 0,
    correction_turns: correction[p] || 0,
  }]))
  // Transfer: one person bears capture while benefit lands elsewhere.
  const totalCapture = Object.values(capture).reduce((s, v) => s + v, 0)
  const totalBenefit = Object.values(benefit).reduce((s, v) => s + v, 0)
  const transferFlag = people.some(p =>
    totalCapture > 0 && (capture[p] || 0) / totalCapture > 0.6 &&
    totalBenefit > 0 && (benefit[p] || 0) / totalBenefit < 0.4)
  // Fat tail: severity cannot be volume-cancelled. A weight-3 failure
  // (missed consequential item in omission sample, owner-confirmed)
  // or weight-3 catch asymmetry is reported separately; many weight-1
  // catches never offset a severe miss.
  const severeMisses = omissions.reduce((n, e) =>
    n + e.missed.filter(m => /severe|derailed|stockout/i.test(String(m))).length, 0)
  const fatTail = {
    severe_misses: severeMisses,
    weight3_catches: catches.filter(e => e.weight === 3).length,
    weight1_catches: catches.filter(e => e.weight === 1).length,
    volume_cancels_severity: false,
    verdict: severeMisses > 0
      ? 'severe_miss_present_not_offset_by_volume' : 'no_severe_miss',
  }
  // Sensitivity: if weighted benefit-vs-interruption sign flips under
  // plausible alternative timing weights, too close to call.
  const altSets = [
    {cooking: 2, work: 1, evening: 1, weekend_morning: 1, other: 1},
    {cooking: 5, work: 3, evening: 3, weekend_morning: 0.5, other: 1},
    {cooking: 1, work: 1, evening: 1, weekend_morning: 2, other: 1},
  ]
  const net = w => weightedCatches -
    interruptions.reduce((sum, e) => sum + w[e.timing], 0)
  const nets = [net(timingW), ...altSets.map(net)]
  const sensitivity = {
    nets_under_plausible_weights: nets,
    verdict: nets.some(n => n > 0) && nets.some(n => n < 0)
      ? 'too_close_to_call_on_these_weights' : 'stable_under_plausible_weights',
  }
  const audits = by('carrying_audit')
  const last = audits[audits.length - 1] || null
  const flag = a => a && a.started_carrying.length >= a.stopped_carrying.length
    && a.started_carrying.length > 0
  const immediate = last ? last.started_carrying.filter(
    x => IMMEDIATE_VETO.test(String(x))) : []
  const consecutiveFlags = audits.length >= 2 &&
    flag(audits[audits.length - 1]) && flag(audits[audits.length - 2])
  const carrying = last ? {
    stopped: last.stopped_carrying.length,
    started: last.started_carrying.length,
    stopped_list: [...last.stopped_carrying],
    started_list: [...last.started_carrying],
    immediate_veto_items: immediate,
    verdict: immediate.length
      ? 'immediate_veto_resentment_monitoring_or_feeding_memory'
      : consecutiveFlags
        ? 'veto_flagged_twice_pause_and_redesign'
        : flag(last)
          ? 'flag_human_judgement_required_lists_shown'
          : 'stopped_carrying_ahead',
  } : null
  return {
    schema: LEDGER_SCHEMA, may_pay: false,
    weighted_catches: weightedCatches, catches: catches.length,
    unweighted: {catches: catches.length,
      interruptions: interruptions.length,
      correction_turns: Object.values(correction).reduce((a, v) => a + v, 0)},
    weights: {timing: timingW, provenance},
    fat_tail: fatTail, sensitivity,
    omission: {samples: omissions.length, missed,
      should_have_surfaced: should,
      rate: should ? missed / should : null},
    weighted_interruptions: weightedInterruptions,
    interruptions: interruptions.length,
    per_person: perPerson, transfer_flag: transferFlag,
    correction_turns: Object.values(correction).reduce((s, v) => s + v, 0),
    carrying,
    turns_saved: turnsSaved === null ? null
      : {value: turnsSaved, label: 'engineering_only',
         pilot_success_criterion: false},
    // Deliberately no composite score.
  }
}
export const syntheticLedgerExample = () => summariseLedger([
  {type: 'consequential_catch', kind: 'derailed_dinner', weight: 3,
   prevented: 'olive oil stockout before dinner', evidence: 'synthetic',
   person: 'parent_b'},
  {type: 'consequential_catch', kind: 'wasted_duplicate', weight: 1,
   prevented: 'duplicate rice', evidence: 'synthetic', person: 'parent_b'},
  {type: 'omission_sample', sampled_at: '2026-12-28', missed: ['tariff'],
   should_have_surfaced: ['tariff', 'olive oil'], owner_confirmed: true},
  {type: 'interruption', timing: 'cooking', bearer: 'parent_a',
   prompted_by: 'stock review'},
  {type: 'interruption', timing: 'weekend_morning', bearer: 'parent_a',
   prompted_by: 'grouped review'},
  {type: 'capture_labour', person: 'parent_a', mode: 'per_item',
   items: 14, turns: 14},
  {type: 'correction_labour', person: 'parent_a', kind: 'fix', turns: 2},
  {type: 'carrying_audit', at: '2026-12-28',
   stopped_carrying: ['olive oil'], started_carrying: []},
], {turnsSaved: 170})
