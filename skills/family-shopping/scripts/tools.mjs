import { planShop, mergeRequests, compareCart } from './core.mjs'
import { demo } from './demo.mjs'
import { schemas } from './schema.mjs'
import { createTracer, aliasFor, hashCanonical, canonicalJson } from './trace.mjs'
import { reasonCodeForCoreReason, reasonCodeForError } from './reason-codes.mjs'
import { planHash } from './timeline.mjs'
// Handlers take (args, now): now is the injected clock (E-02). Hosts that do
// not supply it get the real clock, exactly as before.
const entries = [
  [
    'demo_shop',
    'Test fictional groceries. No retailer or owner data.',
    {},
    (_args, now) => ({ simulation: true, ...planShop(demo(now), now) }),
  ],
  [
    'plan_my_shop',
    'Compare complete grocery quotes and return an owner review. Use integer minor units. See references/contract.md.',
    { policy: schemas.policy, quotes: schemas.quotes },
    (args, now) => planShop(args, now),
  ],
  [
    'merge_requests',
    'Group household requests and flag possible duplicates without adding quantities.',
    { requests: schemas.requests },
    (args) => mergeRequests(args),
  ],
  [
    'review_my_shop',
    'Compare a normalized cart with a fresh plan. This cannot authorize a purchase.',
    { policy: schemas.policy, quotes: schemas.quotes, cart: schemas.cart },
    (args, now) => compareCart(args, now),
  ],
]
const paymentFields = new Set([
  'pay',
  'payment',
  'paymentmethod',
  'paymentdetails',
  'paymenttoken',
  'paymenturl',
  'card',
  'cards',
  'cardnumber',
  'carddetails',
  'cvv',
  'cvc',
  'pan',
  'iban',
  'bankaccount',
  'wallet',
  'maypay',
  'checkouturl',
])
function rejectPaymentFields(x, depth = 0) {
  if (depth > 32) throw Error('invalid_input')
  if (Array.isArray(x)) {
    for (const v of x) rejectPaymentFields(v, depth + 1)
    return
  }
  if (x && typeof x === 'object')
    for (const [k, v] of Object.entries(x)) {
      if (paymentFields.has(k.toLowerCase().replace(/[^a-z]/g, '')))
        throw Error('payment_field_rejected')
      rejectPaymentFields(v, depth + 1)
    }
}
function valid(x, s) {
  if (s.enum && !s.enum.includes(x)) return false
  switch (s.type) {
    case 'object': {
      if (!x || typeof x !== 'object' || Array.isArray(x)) return false
      if (s.required?.some((k) => !Object.hasOwn(x, k))) return false
      return Object.entries(x).every(([k, v]) => {
        if (s.properties && Object.hasOwn(s.properties, k)) return valid(v, s.properties[k])
        if (s.additionalProperties === false) return false
        if (s.additionalProperties && typeof s.additionalProperties === 'object')
          return valid(v, s.additionalProperties)
        return true
      })
    }
    case 'array':
      return Array.isArray(x) && x.length <= 1000 && x.every((v) => valid(v, s.items))
    case 'string':
      return (
        typeof x === 'string' &&
        (s.minLength === undefined || x.length >= s.minLength) &&
        (s.maxLength === undefined || x.length <= s.maxLength) &&
        (!s.pattern || new RegExp(s.pattern).test(x))
      )
    case 'integer':
      return (
        Number.isSafeInteger(x) &&
        (s.minimum === undefined || x >= s.minimum) &&
        (s.maximum === undefined || x <= s.maximum)
      )
    case 'boolean':
      return typeof x === 'boolean'
    default:
      return true
  }
}
export const tools = entries.map(([name, description, properties]) => ({
  name,
  description,
  inputSchema: {
    type: 'object',
    properties,
    required: Object.keys(properties),
    additionalProperties: false,
  },
  annotations: {
    readOnlyHint: true,
    openWorldHint: false,
    destructiveHint: false,
    idempotentHint: true,
  },
}))

// Trace emission (E-02) is observation only: it reads the result core already
// produced and never feeds back into it. Store labels leave only as opaque
// aliases; amounts are integer cents; may_pay=false on every event.
function traceResult(tracer, name, args, result) {
  if (name === 'merge_requests') {
    const duplicateGroups = result.groups.filter((g) => g.conflict).length
    tracer.emit('list.merged', {
      outcome: result.status,
      requestCount: args.requests.length,
      duplicateGroups,
      needsOwnerResolution: result.status === 'needs_owner_resolution',
      ...(duplicateGroups ? { reasonCode: 'BSK-DUP-NEEDS-RESOLUTION' } : {}),
    })
    return
  }
  if (name === 'review_my_shop') {
    const stopped = result.status === 'stop_and_requote'
    tracer.emit('comparison.decided', {
      outcome: result.status,
      ...(stopped ? { reasonCode: 'BSK-APR-CHANGED-CART' } : {}),
    })
    if (stopped) {
      tracer.emit('approval.expired', {
        outcome: 'stop_and_requote',
        reasonCode: 'BSK-APR-CHANGED-CART',
        changedFields: ['cart'],
        planHash: planHash(args.cart),
        totalCents: args.cart.total,
      })
      tracer.emit('guardrail.triggered', {
        outcome: 'stop_and_requote',
        reasonCode: 'BSK-APR-CHANGED-CART',
        guardrailId: 'approval_carried_across_change',
        severity: 'stop',
      })
    }
    return
  }
  // demo_shop / plan_my_shop
  for (const quote of result.quotes) {
    tracer.emit(
      'quote.evaluated',
      quote.eligible
        ? {
            outcome: 'eligible',
            storeAlias: aliasFor(quote.store),
            eligible: true,
            goodsCents: quote.goods,
            feesCents: quote.fees,
            discountCents: quote.discount,
            totalCents: quote.total,
          }
        : {
            outcome: 'excluded',
            storeAlias: aliasFor(quote.store),
            eligible: false,
            reasonCode: reasonCodeForCoreReason(quote.reason),
          },
    )
  }
  const eligible = result.quotes.filter((q) => q.eligible)
  tracer.emit(
    'comparison.decided',
    result.recommendation
      ? {
          outcome: result.status,
          eligibleCount: eligible.length,
          recommendedAlias: aliasFor(result.recommendation.store),
          totalCents: result.recommendation.total,
          ...(result.alternative ? { spreadCents: result.alternative.difference } : {}),
        }
      : {
          outcome: result.status,
          eligibleCount: eligible.length,
          reasonCode: 'BSK-QTE-NO-ELIGIBLE',
        },
  )
  if (result.recommendation) {
    tracer.emit('approval.requested', {
      outcome: 'owner_review',
      actor: 'host',
      planHash: planHash(result.recommendation),
      totalCents: result.recommendation.total,
      expiry: result.recommendation.expires,
    })
  }
}

// run(name, args, {onTrace, now, runId})
// - onTrace(event): host sink for basket.trace.v1 events. Default no-op.
// - now: fixed ms integer or () => ms (deterministic evals); default real clock.
// - runId: opaque host id, reused as traceId.
// Results and thrown errors are identical with or without tracing.
export function run(name, args = {}, { onTrace, now, runId } = {}) {
  const nowMs = typeof now === 'function' ? now() : now
  if (now !== undefined && !(Number.isSafeInteger(nowMs) && nowMs >= 0))
    throw Error('invalid_input')
  const clock = nowMs ?? Date.now()
  const revision = Number.isSafeInteger(args?.policy?.revision) ? args.policy.revision : null
  const tracer = createTracer({ onTrace, now: clock, runId, revision })
  const started = performance.now()
  // Depth/size guard before any recursive canonicalisation of
  // untrusted args: deep nesting is invalid_input, not a stack crash.
  const depthCheck = (x, d = 0) => {
    if (d > 32) throw Error('invalid_input')
    if (Array.isArray(x)) for (const v of x) depthCheck(v, d + 1)
    else if (x && typeof x === 'object')
      for (const v of Object.values(x)) depthCheck(v, d + 1)
  }
  depthCheck(args ?? {})
  let inputJson
  try {
    inputJson = canonicalJson(args ?? null)
  } catch {
    throw Error('invalid_input')
  }
  tracer.emit('run.started', {
    outcome: 'started',
    tool: typeof name === 'string' && /^[a-z_]{1,40}$/.test(name) ? name : 'unknown',
    inputHash: hashCanonical(args ?? null),
    inputBytes: new TextEncoder().encode(inputJson).length,
  })
  try {
    const item = entries.find((x) => x[0] === name)
    if (!item) throw Error('unknown_tool')
    if (
      !args ||
      typeof args !== 'object' ||
      Array.isArray(args) ||
      Object.keys(args).some((x) => !Object.hasOwn(item[2], x))
    )
      throw Error('invalid_input')
    rejectPaymentFields(args)
    if (
      Object.entries(item[2]).some(
        ([k, schema]) => !Object.hasOwn(args, k) || !valid(args[k], schema),
      )
    )
      throw Error('invalid_input')
    const result = item[3](args, clock)
    traceResult(tracer, name, args, result)
    tracer.emit('run.completed', {
      outcome: result.status ?? 'completed',
      durationMs: Math.max(0, Math.round(performance.now() - started)),
    })
    return result
  } catch (error) {
    const reasonCode = reasonCodeForError(error)
    if (error?.message === 'payment_field_rejected') {
      tracer.emit('guardrail.triggered', {
        outcome: 'denied',
        reasonCode,
        guardrailId: 'nested_payment_field',
        severity: 'deny',
      })
    }
    tracer.emit('run.failed', {
      outcome: 'denied',
      reasonCode,
      durationMs: Math.max(0, Math.round(performance.now() - started)),
    })
    throw error
  }
}
