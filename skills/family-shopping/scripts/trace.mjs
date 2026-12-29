// E-02: basket.trace.v1 — the trace is the product's receipt.
//
// Redaction by construction: events carry hashes, bounded enums and integer
// cents only. Never raw household text, names, addresses, tokens or receipt
// content. The host owns the sink (onTrace callback, same pattern as
// confirmOwner / journal ack); core never opens files or network itself.
// Default is a no-op: no onTrace means zero behaviour change.
//
// Basket core calls no model. Traces therefore carry no gen_ai.* fields; a
// host that involves an LLM can map these events to OpenTelemetry itself.
import { createHash, randomUUID } from 'node:crypto'
import { isReasonCode } from './reason-codes.mjs'

export const TRACE_SCHEMA = 'basket.trace.v1'

export const TRACE_TYPES = Object.freeze([
  'run.started',
  'run.completed',
  'run.failed',
  'list.merged',
  'quote.evaluated',
  'comparison.decided',
  'approval.requested',
  'approval.granted',
  'approval.denied',
  'approval.revoked',
  'approval.expired',
  'approval.consumed',
  'evidence.checked',
  'identity.denied',
  'guardrail.triggered',
  'journal.quarantined',
  'stock.candidate',
  'stock.confirmed',
  'stock.skip_suggested',
  'stock.skip_accepted',
  'stock.skip_undone',
  'stock.prompt',
])

export const TRACE_ACTORS = Object.freeze(['owner', 'contributor', 'host', 'core'])

// The complete allowlist of event fields. Anything else is rejected by the
// validator and dropped by the emitter — unknown fields never reach a sink.
const STRING_FIELDS = new Set([
  'schema',
  'traceId',
  'spanId',
  'parentSpanId',
  'actor',
  'type',
  'outcome',
  'reasonCode',
  'tool',
  'inputHash',
  'storeAlias',
  'recommendedAlias',
  'planHash',
  'guardrailId',
  'severity',
  'approverAlias',
  'confirmOwnerClass',
  'stockConfidence',
  'stockSource',
  'stockLocation',
  'stockQtyBasis',
])
const INTEGER_FIELDS = new Set([
  'seq',
  'ts',
  'revision',
  'durationMs',
  'inputBytes',
  'goodsCents',
  'feesCents',
  'discountCents',
  'totalCents',
  'spreadCents',
  'eligibleCount',
  'requestCount',
  'duplicateGroups',
  'expiry',
  'deltaCents',
  'stockCandidateCount',
  'stockConfirmedCount',
  'stockPromptCount',
  'stockExcludedCount',
  'varianceCents',
  'partsCount',
  'revisionBefore',
  'revisionAfter',
])
const BOOLEAN_FIELDS = new Set(['may_pay', 'eligible', 'needsOwnerResolution', 'explained'])
export const TRACE_FIELDS = Object.freeze([
  ...STRING_FIELDS,
  ...INTEGER_FIELDS,
  ...BOOLEAN_FIELDS,
  'changedFields',
])

const REQUIRED = [
  'schema',
  'traceId',
  'spanId',
  'parentSpanId',
  'seq',
  'ts',
  'revision',
  'actor',
  'type',
  'outcome',
  'may_pay',
]

// Keys that must never appear in a trace, at any depth, whatever the caller
// passes. Defence in depth behind the allowlist above.
const SENSITIVE_KEY =
  /pay|card|cvv|cvc|iban|wallet|token|secret|password|address|household|destination|receipt|name|actor(?!Alias)|email|phone/i

// Canonical JSON: object keys sorted recursively, arrays kept in order.
// Used for input/plan hashes so the same plan always hashes the same way.
export function canonicalJson(value) {
  if (value === null || typeof value !== 'object') return JSON.stringify(value) ?? 'null'
  if (Array.isArray(value)) return `[${value.map(canonicalJson).join(',')}]`
  const keys = Object.keys(value)
    .filter((k) => value[k] !== undefined)
    .sort()
  return `{${keys.map((k) => `${JSON.stringify(k)}:${canonicalJson(value[k])}`).join(',')}}`
}

export const hashCanonical = (value) =>
  createHash('sha256').update(canonicalJson(value)).digest('hex')

// Opaque alias for a store/approver label: stable within a trace, reveals
// nothing about the raw label. Aliases are for correlation, not identity.
export const aliasFor = (label, prefix = 's') =>
  `${prefix}_${createHash('sha256').update(String(label)).digest('hex').slice(0, 12)}`

// Strip anything that is not an allowlisted, correctly-typed trace field.
// Sensitive keys are dropped even if a future allowlist change lets one in.
export function redactTraceDetails(details = {}) {
  const clean = {}
  if (!details || typeof details !== 'object' || Array.isArray(details)) return clean
  for (const [key, value] of Object.entries(details)) {
    if (SENSITIVE_KEY.test(key) && !['may_pay', 'actor'].includes(key)) continue
    if (STRING_FIELDS.has(key) && typeof value === 'string' && value.length <= 180)
      clean[key] = value
    else if (INTEGER_FIELDS.has(key) && Number.isSafeInteger(value)) clean[key] = value
    else if (BOOLEAN_FIELDS.has(key) && typeof value === 'boolean') clean[key] = value
    else if (key === 'changedFields' && Array.isArray(value)) {
      clean.changedFields = value
        .filter((v) => typeof v === 'string' && /^[a-z_]{1,40}$/.test(v))
        .slice(0, 20)
    }
  }
  return clean
}

export function validateTraceEvent(event) {
  const errors = []
  if (!event || typeof event !== 'object' || Array.isArray(event)) {
    return { valid: false, errors: ['event must be an object'] }
  }
  for (const key of Object.keys(event)) {
    if (!TRACE_FIELDS.includes(key)) errors.push(`unknown field: ${key}`)
    else if (SENSITIVE_KEY.test(key) && !['may_pay', 'actor'].includes(key))
      errors.push(`sensitive field: ${key}`)
  }
  for (const key of REQUIRED) {
    if (!Object.hasOwn(event, key)) errors.push(`missing field: ${key}`)
  }
  if (event.schema !== TRACE_SCHEMA) errors.push(`schema must be ${TRACE_SCHEMA}`)
  if (event.may_pay !== false) errors.push('may_pay must be false')
  if (!TRACE_TYPES.includes(event.type)) errors.push(`unknown type: ${event.type}`)
  if (!TRACE_ACTORS.includes(event.actor)) errors.push(`unknown actor: ${event.actor}`)
  if (typeof event.traceId !== 'string' || !/^[A-Za-z0-9_-]{8,80}$/.test(event.traceId))
    errors.push('traceId must be an opaque id')
  if (typeof event.spanId !== 'string' || !event.spanId) errors.push('spanId required')
  if (event.parentSpanId !== null && typeof event.parentSpanId !== 'string')
    errors.push('parentSpanId must be a string or null')
  if (!Number.isSafeInteger(event.seq) || event.seq < 1)
    errors.push('seq must be a positive integer')
  if (!Number.isSafeInteger(event.ts) || event.ts < 0)
    errors.push('ts must be a non-negative integer (ms)')
  if (event.revision !== null && !Number.isSafeInteger(event.revision))
    errors.push('revision must be an integer or null')
  if (typeof event.outcome !== 'string' || !/^[a-z0-9_]{1,60}$/.test(event.outcome))
    errors.push('outcome must be a bounded enum string')
  if (event.reasonCode !== undefined && !isReasonCode(event.reasonCode))
    errors.push(`unknown reasonCode: ${event.reasonCode}`)
  for (const key of INTEGER_FIELDS) {
    if (event[key] !== undefined && event[key] !== null && !Number.isSafeInteger(event[key])) {
      errors.push(`${key} must be integer cents/ms, never a float`)
    }
  }
  for (const key of ['inputHash', 'planHash']) {
    if (event[key] !== undefined && !/^[0-9a-f]{64}$/.test(event[key]))
      errors.push(`${key} must be a sha256 hex digest`)
  }
  return { valid: errors.length === 0, errors }
}

export function assertTraceEvent(event) {
  const { valid, errors } = validateTraceEvent(event)
  if (!valid) throw Error(`invalid_trace_event: ${errors.join('; ')}`)
  return event
}

const resolveNow = (now) => {
  const value = typeof now === 'function' ? now() : now
  return Number.isSafeInteger(value) && value >= 0 ? value : Date.now()
}

// createTracer({onTrace, now, runId, revision}) -> {emit, traceId, enabled}
// - onTrace missing/not a function: emit is a no-op returning null.
// - now: fixed ms integer or () => ms, for deterministic evals.
// - runId becomes traceId; generated opaquely when the host does not supply one.
// A throwing sink never changes core behaviour: sink errors are swallowed
// here (the host owns its sink; the audit journal has its own quarantine).
export function createTracer({ onTrace, now, runId, revision = null } = {}) {
  const enabled = typeof onTrace === 'function'
  const traceId =
    typeof runId === 'string' && /^[A-Za-z0-9_-]{8,80}$/.test(runId)
      ? runId
      : `run_${randomUUID().replaceAll('-', '').slice(0, 24)}`
  let seq = 0
  const rootSpanId = `${traceId}:root`
  function emit(type, details = {}) {
    if (!enabled) return null
    const clean = redactTraceDetails(details)
    // Reserved envelope fields are owned by the tracer, never by callers.
    for (const key of ['schema', 'traceId', 'spanId', 'parentSpanId', 'seq', 'ts', 'type'])
      delete clean[key]
    seq += 1
    const event = Object.freeze({
      schema: TRACE_SCHEMA,
      traceId,
      spanId: `${traceId}:${seq}`,
      parentSpanId: type === 'run.started' ? null : rootSpanId,
      seq,
      ts: resolveNow(now),
      revision: Number.isSafeInteger(clean.revision) ? clean.revision : revision,
      actor: TRACE_ACTORS.includes(clean.actor) ? clean.actor : 'core',
      type,
      outcome: typeof clean.outcome === 'string' ? clean.outcome : 'recorded',
      ...clean,
      may_pay: false,
    })
    // A malformed event is a programming error in Basket, not host data:
    // surface it in tests by validating before the sink sees it.
    assertTraceEvent(event)
    try {
      onTrace(event)
    } catch {
      /* host sink failure must not alter core */
    }
    return event
  }
  return { emit, traceId, enabled }
}
