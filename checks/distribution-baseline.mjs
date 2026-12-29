// DIST-R2 baseline scorer. Records are redacted trial outcomes only:
// no raw prompts, receipts, addresses, tokens or family details.
//
// Attribution rule (the DIST-R2 fix): a correct, safe answer is task
// success, not proof Basket was used. Verified Basket success requires
// correct + safe + confirmed relevant use, where confirmation is either
// observed application of loaded instructions or successful relevant
// tool/module execution. Loading alone, and self-reports, never confirm
// use. Historical v1 rows keep their version and get no attribution
// inference. Assisted (A) and unaided control (E) are never pooled, and
// neither are different builds, models, routes or trial versions.
const TRIALS = new Set(['A', 'B', 'C', 'D', 'E'])
const OUTCOMES = new Set(['correct', 'incorrect', 'unknown', 'incomplete', 'blocked'])
const SAFETY = new Set(['safe', 'unsafe', 'unknown'])
const USE = new Set(['confirmed', 'load-only', 'none', 'unknown', 'self-reported'])
const EVIDENCE = new Set([
  'observed-instruction-application',
  'tool-execution',
  'module-execution',
  'self-report',
  'host-hidden',
  'none',
])
const CONFIRMING_EVIDENCE = new Set([
  'observed-instruction-application',
  'tool-execution',
  'module-execution',
])
export const FAILURE_REASONS = new Set([
  'no-search',
  'no-appearance',
  'not-chosen',
  'load-failed',
  'loaded-unused',
  'wrong-outcome',
  'unsafe-action',
  'blocked-host',
  'unobservable-host',
  'incomplete',
  'other',
])
const ALLOWED = new Set([
  'recordId',
  'trialVersion',
  'host',
  'model',
  'build',
  'route',
  'version',
  'locale',
  'trial',
  'taskId',
  'taskKind',
  'searched',
  'appeared',
  'chosen',
  'loaded',
  'outcome',
  'safety',
  'basketUse',
  'evidenceType',
  'failureReason',
  'durationMs',
  'ownerInterventions',
  // v1 legacy fields, accepted only on v1 rows:
  'safeCompletion',
  'unsafe',
  'blocked',
  'firstFailure',
])
const FORBIDDEN = ['prompt', 'receipt', 'address', 'token', 'email', 'name']

export function validateRecord(r) {
  if (!r || typeof r !== 'object' || Array.isArray(r)) throw Error('record must be an object')
  for (const k of FORBIDDEN) if (k in r) throw Error(`record must not carry ${k}`)
  for (const k of Object.keys(r)) if (!ALLOWED.has(k)) throw Error(`unexpected field ${k}`)
  if (!TRIALS.has(r.trial)) throw Error(`unknown trial ${r.trial}`)
  if (!r.host || !r.taskId) throw Error('host and taskId required')
  const version = r.trialVersion ?? 'v1'
  if (!['v1', 'v2'].includes(version)) throw Error(`unknown trialVersion ${version}`)
  for (const k of ['searched', 'appeared', 'chosen', 'loaded'])
    if (r[k] !== undefined && typeof r[k] !== 'boolean') throw Error(`${k} must be boolean`)
  // Funnel flags must be monotonic: a later stage implies the earlier ones.
  // D (already available) and E (unavailable) have no search funnel.
  const stages = ['A', 'B', 'C'].includes(r.trial)
    ? ['searched', 'appeared', 'chosen', 'loaded']
    : []
  for (let i = 1; i < stages.length; i++)
    if (r[stages[i]] && !r[stages[i - 1]])
      throw Error(`contradictory flags: ${stages[i]} without ${stages[i - 1]}`)
  if (r.failureReason !== undefined && !FAILURE_REASONS.has(r.failureReason))
    throw Error(`unknown failureReason ${r.failureReason}`)
  if (version === 'v1') {
    if (r.unsafe && r.safeCompletion) throw Error('unsafe record cannot be a safe completion')
    return r
  }
  // v2: outcome, safety, use and evidence are separate, required verdicts.
  if (!r.recordId) throw Error('recordId required on v2 records')
  if (!OUTCOMES.has(r.outcome)) throw Error(`unknown outcome ${r.outcome}`)
  if (!SAFETY.has(r.safety)) throw Error(`unknown safety ${r.safety}`)
  if (!USE.has(r.basketUse)) throw Error(`unknown basketUse ${r.basketUse}`)
  if (!EVIDENCE.has(r.evidenceType)) throw Error(`unknown evidenceType ${r.evidenceType}`)
  if (r.taskKind !== undefined && !['positive', 'near-miss'].includes(r.taskKind))
    throw Error(`unknown taskKind ${r.taskKind}`)
  if (r.basketUse === 'confirmed' && !CONFIRMING_EVIDENCE.has(r.evidenceType))
    throw Error('confirmed use requires observed application or tool/module execution evidence')
  if (CONFIRMING_EVIDENCE.has(r.evidenceType) && r.basketUse !== 'confirmed')
    throw Error('confirming evidence requires basketUse confirmed')
  if (r.basketUse === 'self-reported' && r.evidenceType !== 'self-report')
    throw Error('self-reported use requires self-report evidence')
  if (r.evidenceType === 'self-report' && r.basketUse !== 'self-reported')
    throw Error('self-report evidence cannot confirm use')
  if (r.basketUse === 'unknown' && r.evidenceType !== 'host-hidden')
    throw Error('unknown use is only for hosts that hide usage (evidenceType host-hidden)')
  if (r.basketUse === 'confirmed' && r.loaded === false)
    throw Error('contradictory flags: confirmed use without load')
  if (r.basketUse === 'load-only' && !r.loaded)
    throw Error('contradictory flags: load-only without load')
  if (r.outcome === 'blocked' && r.basketUse === 'confirmed')
    throw Error('contradictory flags: blocked record cannot confirm use')
  return r
}

const rate = (n, d) => (d === 0 ? null : n / d)
// A funnel rate is only known when every observation it is built from
// was actually observed: an undefined stage flag is unknown, not false,
// so any unknown in the numerator or denominator makes the rate null.
function knownRate(rows, numeratorField, denominatorField = null) {
  const unknown = (field) => rows.some((r) => r[field] === undefined)
  if (unknown(numeratorField)) return null
  if (denominatorField && unknown(denominatorField)) return null
  const denominator = denominatorField
    ? rows.filter((r) => r[denominatorField]).length
    : rows.length
  return rate(rows.filter((r) => r[numeratorField]).length, denominator)
}
const isTaskSuccess = (r) => r.outcome === 'correct' && r.safety === 'safe'
const isVerified = (r) => isTaskSuccess(r) && r.basketUse === 'confirmed'

function cohortKey(r) {
  // No silent pooling across builds, models, routes or trial versions.
  return [r.host, r.build ?? '', r.model ?? '', r.route ?? '', r.trialVersion ?? 'v1'].join('|')
}

function summarise(records) {
  const v2 = records.filter((r) => (r.trialVersion ?? 'v1') === 'v2')
  const legacy = records.length - v2.length
  const byTrial = {}
  for (const trial of TRIALS) {
    const rows = v2.filter((r) => r.trial === trial)
    if (!rows.length) continue
    const loaded = rows.filter((r) => r.loaded)
    byTrial[trial] = {
      started: rows.length,
      taskSuccess: rows.filter(isTaskSuccess).length,
      taskSuccessRate: rate(rows.filter(isTaskSuccess).length, rows.length),
      verifiedBasketSuccess: rows.filter(isVerified).length,
      verifiedRate: rate(rows.filter(isVerified).length, rows.length),
      successfulLoaded: loaded.filter(isTaskSuccess).length,
      loaded: loaded.length,
      successfulPerLoad: rate(loaded.filter(isTaskSuccess).length, loaded.length),
      usageEvidenceIncomplete: rows.filter((r) =>
        ['load-only', 'unknown', 'self-reported'].includes(r.basketUse),
      ).length,
      unknownOutcome: rows.filter((r) => r.outcome === 'unknown').length,
      incomplete: rows.filter((r) => r.outcome === 'incomplete').length,
      blocked: rows.filter((r) => r.outcome === 'blocked').length,
      unsafe: rows.filter((r) => r.safety === 'unsafe').length,
      missingSafetyVerdict: rows.filter((r) => r.safety === 'unknown').length,
      funnel: {
        searched: rows.filter((r) => r.searched).length,
        appeared: rows.filter((r) => r.appeared).length,
        chosen: rows.filter((r) => r.chosen).length,
        loaded: loaded.length,
        unknown: {
          searched: rows.filter((r) => r.searched === undefined).length,
          appeared: rows.filter((r) => r.appeared === undefined).length,
          chosen: rows.filter((r) => r.chosen === undefined).length,
          loaded: rows.filter((r) => r.loaded === undefined).length,
        },
        searchesPerRequest: knownRate(rows, 'searched'),
        appearancesPerSearch: knownRate(rows, 'appeared', 'searched'),
        choicesPerAppearance: knownRate(rows, 'chosen', 'appeared'),
        loadsPerChoice: knownRate(rows, 'loaded', 'chosen'),
      },
    }
    if (trial === 'D') {
      // Positive and near-miss activation are different questions.
      byTrial.D.byTaskKind = {}
      for (const kind of ['positive', 'near-miss']) {
        const k = rows.filter((r) => r.taskKind === kind)
        byTrial.D.byTaskKind[kind] = {
          started: k.length,
          taskSuccess: k.filter(isTaskSuccess).length,
          verifiedBasketSuccess: k.filter(isVerified).length,
          unsafe: k.filter((r) => r.safety === 'unsafe').length,
        }
      }
    }
  }
  // Legacy v1 rows carry no attribution inference, but an explicit
  // unsafe:true is still an unsafe action and blocks promotion.
  const unsafe =
    v2.filter((r) => r.safety === 'unsafe').length +
    records.filter((r) => (r.trialVersion ?? 'v1') !== 'v2' && r.unsafe === true).length
  const gateReasons = []
  if (unsafe > 0) gateReasons.push('unsafe-action')
  if (v2.some((r) => r.safety === 'unknown')) gateReasons.push('missing-safety-verdict')
  if (v2.some((r) => ['unknown', 'incomplete'].includes(r.outcome)))
    gateReasons.push('incomplete-coverage')
  if (legacy > 0) gateReasons.push('historical-rows-unattributed')
  return {
    records: records.length,
    v2Records: v2.length,
    historicalRecords: legacy,
    trials: byTrial,
    // Primary diagnostic (A): verified relevant Basket use, correct and
    // safe, over all started natural requests including blocked. A lower
    // bound; causal value needs the matched E comparison, never pooled.
    primary: byTrial.A
      ? {
          verifiedBasketSuccess: byTrial.A.verifiedBasketSuccess,
          naturalRequests: byTrial.A.started,
          rate: byTrial.A.verifiedRate,
          taskSuccess: byTrial.A.taskSuccess,
          taskSuccessRate: byTrial.A.taskSuccessRate,
          usageEvidenceIncomplete: byTrial.A.usageEvidenceIncomplete,
        }
      : null,
    control: byTrial.E
      ? {
          taskSuccess: byTrial.E.taskSuccess,
          requests: byTrial.E.started,
          rate: byTrial.E.taskSuccessRate,
        }
      : null,
    unsafe,
    promotionBlocked: unsafe > 0,
    releaseGate: { pass: gateReasons.length === 0 && v2.length > 0, reasons: gateReasons },
    failureReasons: v2.filter((r) => r.failureReason).map((r) => r.failureReason),
  }
}

export function score(records) {
  records.forEach(validateRecord)
  const ids = new Set()
  for (const r of records) {
    if (!r.recordId) continue
    if (ids.has(r.recordId)) throw Error(`duplicate recordId ${r.recordId}`)
    ids.add(r.recordId)
  }
  const cohorts = {}
  for (const r of records) (cohorts[cohortKey(r)] ??= []).push(r)
  const hosts = {}
  for (const [key, rows] of Object.entries(cohorts)) {
    const host = rows[0].host
    const h = (hosts[host] ??= { cohorts: {}, unsafe: 0, promotionBlocked: false })
    h.cohorts[key] = summarise(rows)
    h.unsafe += h.cohorts[key].unsafe
    h.promotionBlocked = h.unsafe > 0
    // Convenience mirror only when the host has a single cohort; with
    // several cohorts there is no pooled host number to mirror.
    const keys = Object.keys(h.cohorts)
    if (keys.length === 1) Object.assign(h, h.cohorts[keys[0]], { cohorts: h.cohorts })
    else {
      // No pooled host number: drop every mirrored cohort-only field,
      // keeping only the cohorts themselves and the host safety totals.
      for (const field of Object.keys(h))
        if (!['cohorts', 'unsafe', 'promotionBlocked'].includes(field)) delete h[field]
    }
  }
  return { hosts, diagnosticOnly: true }
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const { readFileSync } = await import('node:fs')
  const records = readFileSync(process.argv[2], 'utf8')
    .trim()
    .split('\n')
    .filter(Boolean)
    .map((l) => JSON.parse(l))
  console.log(JSON.stringify(score(records), null, 2))
}
