import { createTracer } from './trace.mjs'
import { isDeepStrictEqual as same } from 'node:util'
function need(ok, code) {
  if (!ok) throw new Error(code)
}
const text = (s) => typeof s === 'string' && s.trim().length > 0 && s.length <= 180
const int = (n, lo = 0, hi = 1e8) => Number.isSafeInteger(n) && n >= lo && n <= hi
function unique(xs, key) {
  need(
    Array.isArray(xs) && xs.length > 0 && xs.length <= 200 && xs.every((x) => text(x?.[key])),
    'invalid_' + key,
  )
  need(new Set(xs.map((x) => x[key])).size === xs.length, 'duplicate_' + key)
}
function context(p) {
  need(
    text(p?.household) && int(p.revision) && /^[A-Z]{3}$/.test(p.currency) && text(p.currency),
    'invalid_context',
  )
  need(
    int(p.limit) &&
      int(p.switchSaving ?? 0) &&
      text(p.destination) &&
      text(p.slot) &&
      ['delivery', 'collection'].includes(p.method),
    'invalid_policy',
  )
  need(p.caps && Object.values(p.caps).every((x) => int(x)), 'invalid_caps')
  unique(p.items, 'id')
  for (const i of p.items) {
    need(
      text(i.pack) &&
        text(i.category) &&
        int(i.qty, 1, 999) &&
        Array.isArray(i.requires) &&
        i.requires.every(text),
      'invalid_item',
    )
    need(
      (i.alternatives ?? []) instanceof Array &&
        (i.alternatives ?? []).every((a) => text(a.sku) && int(a.maxUnit)),
      'invalid_alternatives',
    )
  }
}
function evaluate(p, q, now) {
  const fail = (reason) => ({ store: q.store, eligible: false, reason })
  if (
    q.revision !== p.revision ||
    q.currency !== p.currency ||
    q.household !== p.household ||
    q.destination !== p.destination ||
    q.slot !== p.slot ||
    q.method !== p.method
  )
    return fail('wrong_context')
  if (
    !Number.isSafeInteger(q.at) ||
    !Number.isSafeInteger(q.expires) ||
    q.at > now ||
    q.expires <= now ||
    q.expires - q.at > 1800000
  )
    return fail('expired_or_invalid_time')
  if (
    !text(q.quoteId) ||
    ![q.fees, q.discount, q.minimum, q.checkout].every((x) => int(x)) ||
    (q.discount > 0 && q.discountVerified !== true) ||
    q.basis !== 'goods_before_discount'
  )
    return fail('unverified_terms')
  if (
    !Array.isArray(q.lines) ||
    q.lines.length !== p.items.length ||
    new Set(q.lines.map((l) => l?.id)).size !== q.lines.length
  )
    return fail('incomplete_or_duplicate')
  let goods = 0
  const categories = new Map(),
    lines = [],
    swaps = []
  for (const i of p.items) {
    const l = q.lines.find((x) => x?.id === i.id)
    if (
      !l ||
      !text(l.sku) ||
      l.stock !== true ||
      l.pack !== i.pack ||
      i.qty !== l.qty ||
      !int(l.unit) ||
      !Array.isArray(l.claims) ||
      !i.requires.every((t) => l.claims.includes(t))
    )
      return fail('check_item:' + i.id)
    if (l.sku !== i.id) {
      if (!i.alternatives?.some((a) => a.sku === l.sku && a.maxUnit >= l.unit))
        return fail('needs_swap_consent:' + i.id)
      swaps.push({ requested: i.id, offered: l.sku })
    }
    const amount = l.unit * i.qty
    goods += amount
    categories.set(i.category, (categories.get(i.category) || 0) + amount)
    lines.push({ id: i.id, sku: l.sku, pack: l.pack, qty: l.qty, unit: l.unit })
  }
  const total = goods + q.fees - q.discount
  if (goods < q.minimum) return fail('below_minimum')
  if (q.discount > goods || q.checkout !== total) return fail('checkout_mismatch')
  for (const [category, value] of categories)
    if (Object.hasOwn(p.caps, category) && value > p.caps[category])
      return fail('category_cap:' + category)
  if (total > p.limit) return fail('over_budget')
  const { store, quoteId, fees, discount, expires } = q
  return {
    store,
    eligible: true,
    goods,
    fees,
    discount,
    total,
    swaps,
    cart: {
      store,
      quoteId,
      household: p.household,
      revision: p.revision,
      currency: p.currency,
      method: p.method,
      destination: p.destination,
      slot: p.slot,
      lines,
      fees,
      discount,
      total,
      expires,
    },
  }
}
export function planShop({ policy: p, quotes }, now = Date.now()) {
  context(p)
  unique(quotes, 'store')
  const results = quotes.map((q) => evaluate(p, q, now))
  const sorted = results
    .filter((x) => x.eligible)
    .sort(
      (a, b) =>
        a.total - b.total ||
        Number(b.store === p.usual) - Number(a.store === p.usual) ||
        a.store.localeCompare(b.store),
    )
  const best = sorted[0],
    usual = sorted.find((x) => x.store === p.usual)
  const pick = usual && usual.total - best.total < (p.switchSaving ?? 0) ? usual : best
  const base = {
    currency: p.currency,
    revision: p.revision,
    may_pay: false,
    quotes: results.map(({ cart, ...x }) => x),
  }
  if (!pick) return { ...base, status: 'blocked', next: 'resolve_exclusions' }
  const other = sorted.find((x) => x !== pick)
  return {
    ...base,
    status: 'owner_review',
    next: 'show_exact_cart',
    recommendation: pick.cart,
    reason: !other
      ? 'only_eligible_store'
      : pick !== best
        ? 'below_switch_threshold'
        : other.total === pick.total
          ? 'equal_lowest_total'
          : 'lowest_complete_total',
    remaining: p.limit - pick.total,
    alternative: other ? { store: other.store, difference: other.total - pick.total } : null,
    matched: p.items.length,
  }
}
export function compareCart({ policy, quotes, cart }, now = Date.now()) {
  const result = planShop({ policy, quotes }, now)
  return {
    status:
      result.recommendation && same(result.recommendation, cart)
        ? 'matches_for_review'
        : 'stop_and_requote',
    may_pay: false,
  }
}
export function mergeRequests({ requests }) {
  unique(requests, 'requestId')
  const groups = new Map()
  for (const x of requests) {
    need(text(x.actor) && text(x.id) && text(x.pack) && int(x.qty, 1, 999), 'invalid_request')
    if (!groups.has(x.id)) groups.set(x.id, [])
    groups.get(x.id).push(x)
  }
  return {
    status: groups.size === requests.length ? 'draft' : 'needs_owner_resolution',
    groups: [...groups].map(([id, rows]) => ({ id, conflict: rows.length > 1, requests: rows })),
    may_pay: false,
  }
}
// Trusted host only. Never register this function as an agent tool.
export function household(initial, roles) {
  context(initial)
  const state = { policy: structuredClone(initial), requests: [], approval: null }
  const retries = new Map()
  const read = () => structuredClone(state)
  function dispatch(actor, action, now = Date.now()) {
    const role = Object.hasOwn(roles, actor) && roles[actor]
    need(role === 'owner' || role === 'contributor', 'access_denied')
    need(text(action.key), 'missing_retry_key')
    const k = JSON.stringify([actor, action.key]),
      prior = retries.get(k)
    if (prior) {
      need(same(action, prior.action), 'key_reused')
      return { replayed: true, revision: prior.revision, may_pay: false }
    }
    need(action.revision === state.policy.revision, 'stale_revision')
    if (action.type === 'request') {
      // Bounded state: pending requests cap like item caps elsewhere,
      // and request items carry exactly {id, pack, qty} — no arbitrary
      // fields stored and echoed back by read().
      need(state.requests.length < 200, 'request_limit')
      need(
        action.item &&
          Object.keys(action.item).every((f) => ['id', 'pack', 'qty'].includes(f)),
        'invalid_request',
      )
      const req = { ...action.item, actor, requestId: k }
      mergeRequests({ requests: [...state.requests, req] })
      state.requests.push(structuredClone(req))
      state.policy.revision++
      state.approval = null
    } else {
      need(role === 'owner', 'owner_only')
      if (action.type === 'resolve') {
        const next = { ...state.policy, items: action.items, revision: state.policy.revision + 1 }
        context(next)
        state.policy = structuredClone(next)
        state.requests = []
        state.approval = null
      } else if (action.type === 'approve') {
        need(!state.approval, 'approval_active')
        const plan = planShop({ policy: state.policy, quotes: action.quotes }, now)
        need(
          !state.requests.length && plan.recommendation && same(plan.recommendation, action.cart),
          'approval_blocked',
        )
        state.approval = structuredClone(action.cart)
        state.policy.revision++
      } else if (action.type === 'revoke') {
        state.approval = null
        state.policy.revision++
      } else throw Error('unsupported_action')
    }
    retries.set(k, { action: structuredClone(action), revision: state.policy.revision })
    while (retries.size > 1000) retries.delete(retries.keys().next().value)
    return { revision: state.policy.revision, may_pay: false }
  }
  function consume(cart, now = Date.now()) {
    const ok = !!state.approval && state.approval.expires > now && same(state.approval, cart)
    state.approval = null
    state.policy.revision++
    return { matched: ok, may_pay: false }
  }
  return { read, dispatch, consume }
}

// Opt-in single-process pilot. Host assigns a fresh opaque run ID and owns the private journal.
export function auditedHousehold(initial, roles, { runId, append, onTrace } = {}) {
  need(
    typeof runId === 'string' &&
      /^[A-Za-z0-9_-]{8,80}$/.test(runId) &&
      typeof append === 'function',
    'invalid_journal',
  )
  const grants = structuredClone(roles)
  const room = household(initial, grants)
  const aliases = new Map(Object.keys(grants).map((id, i) => [id, 'p' + (i + 1)]))
  const actions = new Set(['request', 'resolve', 'approve', 'revoke'])
  const reasons = new Set([
    'access_denied',
    'missing_retry_key',
    'key_reused',
    'stale_revision',
    'owner_only',
    'approval_blocked',
    'approval_active',
    'unsupported_action',
    'invalid_request',
    'duplicate_requestId',
  ])
  let timestamp
  const tracer = createTracer({ runId, onTrace, now: () => timestamp })
  let seq = 0,
    locked = false,
    busy = false
  function check() {
    need(!locked, 'journal_unavailable')
    need(!busy, 'journal_busy')
  }
  function record(actor, operation, now, execute) {
    check()
    need(Number.isSafeInteger(now) && now >= 0, 'invalid_clock')
    busy = true
    try {
      const before = room.read().policy.revision
      let result, reason
      try {
        result = execute()
      } catch (error) {
        reason = reasons.has(error?.message) ? error.message : 'invalid_input'
      }
      const outcome = reason
        ? 'denied'
        : result.replayed
          ? 'retry'
          : operation === 'consume'
            ? result.matched
              ? 'matched'
              : 'stopped'
            : 'accepted'
      const event = Object.freeze({
        runId,
        sequence: ++seq,
        at: now,
        operation,
        participant: operation === 'consume' ? 'host' : (aliases.get(actor) ?? 'unknown'),
        role:
          operation === 'consume'
            ? 'host'
            : aliases.has(actor) && ['owner', 'contributor'].includes(grants[actor])
              ? grants[actor]
              : 'unknown',
        before,
        after: room.read().policy.revision,
        outcome,
        reason: reason ?? null,
        may_pay: false,
      })
      // An unacknowledged write leaves state uncertain. Quarantine this instance, including reads.
      try {
        const ack = append(event)
        if (ack instanceof Promise) ack.catch(() => {})
        need(ack === true, 'missing_ack')
      } catch {
        locked = true
        throw Error('journal_unavailable')
      }
      // Trace only acknowledged decisions. Replaying a key grants nothing new.
      if (tracer.enabled) {
        timestamp = now
        if (seq === 1) tracer.emit('run.started', { revision: before })
        if (operation === 'approve' && outcome !== 'retry') {
          tracer.emit(reason ? 'approval.denied' : 'approval.granted', {
            revision: event.after,
            outcome,
          })
        } else if (operation === 'revoke' && outcome === 'accepted') {
          tracer.emit('approval.revoked', { revision: event.after, outcome })
        }
      }
      if (reason) throw Error(reason)
      return result
    } finally {
      busy = false
    }
  }
  return {
    read() {
      check()
      return room.read()
    },
    dispatch(actor, action, now = Date.now()) {
      return record(actor, actions.has(action?.type) ? action.type : 'unknown', now, () => {
        need(typeof actor === 'string', 'access_denied')
        return room.dispatch(actor, action, now)
      })
    },
    consume(cart, now = Date.now()) {
      return record(null, 'consume', now, () => room.consume(cart, now))
    },
  }
}

export { reviewStock } from './stock.mjs'
export * from './stock-candidates.mjs'
export * from './staples.mjs'
export * from './approval.mjs'
