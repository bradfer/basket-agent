// Vamshi-feedback build (26 Dec 2026): approval fatigue is the core risk.
// Owner-set tolerances, provenance on the proof slip, stale-HAVE decay and a
// no-login adversarial demo. Host-only: no new MCP tool, may_pay=false.
// Tolerances are owner judgement, never agent improvisation: default is
// exact (zero tolerance), allergen-relevant lines never tolerate, and every
// tolerated change stays visible on the slip.
// Follow-up (27 Dec 2026): tolerances are proposed in context, not set
// abstractly upfront — Basket proposes a standing tolerance only after the
// owner has approved the same kind of change repeatedly, the slip shows
// cumulative tolerated drift against an owner budget, and standing
// tolerances are resurfaced for review so they never become invisible
// standing permission. Proposals are never silently learned.
import { demo } from './demo.mjs'
import { planShop, mergeRequests } from './core.mjs'
import { validateStockCandidates, STOCK_FRESHNESS_MS } from './stock-candidates.mjs'
import { formatCents } from './reason-codes.mjs'
export {
  TOLERANCE_PROPOSAL_THRESHOLDS,
  proposeTolerances,
  declineToleranceProposal,
  acceptToleranceProposal,
  revokeTolerance,
  recordToleranceUse,
  standingToleranceReview,
} from './tolerance-proposals.mjs'

const text = (x) => typeof x === 'string' && x.trim().length > 0 && x.length <= 180
const int = (n, lo = 0, hi = 1e8) => Number.isSafeInteger(n) && n >= lo && n <= hi
const need = (ok, code) => {
  if (!ok) throw Error(code)
}

export const TOLERANCE_SCHEMA = 'basket.approval-tolerances.v1'
// Exact by default: a one-cent change expires approval unless the owner
// accepted a tolerance. Example owner setting: substitute same pack up to
// 50c/line, re-ask if total moves >200c, allergen lines never.
// maxCumulativeDriftCents caps the sum of absolute tolerated line drift in
// one basket (ten tolerated 40c changes are a €4 basket nobody approved),
// separate from the net total delta. It defaults to maxTotalDeltaCents so
// existing owner settings keep their meaning.
const DATE_RE = /^\d{4}-\d{2}-\d{2}$/
const TIME_RE = /^([01]\d|2[0-3]):[0-5]\d$/
const validDate = (d) =>
  typeof d === 'string' &&
  DATE_RE.test(d) &&
  !Number.isNaN(Date.parse(`${d}T00:00:00Z`)) &&
  new Date(`${d}T00:00:00Z`).toISOString().slice(0, 10) === d
const validTime = (t) => typeof t === 'string' && TIME_RE.test(t)

// Slot-window tolerance (27 Dec 2026, peer-agent pressure test): context
// splits in two. Identity context (store, currency, destination,
// household, dietary constraints, revision) and delivery method sit
// outside tolerances, always — changing one is a different decision
// wearing the same basket. The delivery slot is the one careful
// parameter exception, and the owner delegates a window, not a delta:
// any slot inside a declared same-day window, fee movement within the
// cumulative drift budget, and freshness dates unchanged. All three
// conditions together, named on the slip; anything else re-approves.
// A slot must be structured ({date, start, end}, HH:MM) to be tolerable;
// a free-text slot label can never be window-checked, so it re-approves.
function validSlotWindow(w) {
  return (
    w === null ||
    (w &&
      typeof w === 'object' &&
      Object.keys(w).every((k) => ['date', 'earliest', 'latest'].includes(k)) &&
      validDate(w.date) &&
      validTime(w.earliest) &&
      validTime(w.latest) &&
      w.earliest < w.latest)
  )
}

export function ownerTolerances({
  maxTotalDeltaCents = 0,
  maxLineDeltaCents = 0,
  maxPriceChangeLineDeltaCents = maxLineDeltaCents,
  maxSubstituteLineDeltaCents = maxLineDeltaCents,
  allowSamePackSubstitute = false,
  maxCumulativeDriftCents = maxTotalDeltaCents,
  neverTolerateIds = [],
  slotWindow = null,
} = {}) {
  need(
    int(maxTotalDeltaCents, 0, 100000) &&
      int(maxLineDeltaCents, 0, 100000) &&
      int(maxPriceChangeLineDeltaCents, 0, 100000) &&
      int(maxSubstituteLineDeltaCents, 0, 100000) &&
      int(maxCumulativeDriftCents, 0, 100000),
    'invalid_tolerances',
  )
  need(
    typeof allowSamePackSubstitute === 'boolean' &&
      Array.isArray(neverTolerateIds) &&
      neverTolerateIds.every(text) &&
      validSlotWindow(slotWindow),
    'invalid_tolerances',
  )
  return Object.freeze({
    schema: TOLERANCE_SCHEMA,
    maxTotalDeltaCents,
    maxLineDeltaCents: Math.max(maxPriceChangeLineDeltaCents, maxSubstituteLineDeltaCents),
    maxPriceChangeLineDeltaCents,
    maxSubstituteLineDeltaCents,
    allowSamePackSubstitute,
    maxCumulativeDriftCents,
    neverTolerateIds: Object.freeze([...new Set(neverTolerateIds)]),
    slotWindow: slotWindow
      ? Object.freeze({
          date: slotWindow.date,
          earliest: slotWindow.earliest,
          latest: slotWindow.latest,
        })
      : null,
    ownerSet: true,
    may_pay: false,
  })
}

function parseSlot(slot) {
  if (!slot || typeof slot !== 'object') return null
  const { date, start, end } = slot
  return validDate(date) && validTime(start) && validTime(end) && start < end
    ? { date, start, end }
    : null
}
const slotLabel = (slot) => {
  const p = parseSlot(slot)
  return p ? `${p.date} ${p.start}–${p.end}` : String(slot ?? 'none')
}

// Freshness evidence must cover every line, from cart.freshnessDates
// ({lineId: 'YYYY-MM-DD'}) or a per-line freshnessDate/useBy. Missing
// evidence is not "unchanged" — it is unverifiable, so it re-approves.
function freshnessMap(cart, lines) {
  const map = Object.create(null) // '__proto__' line id must not vanish
  for (const id of [...lines.keys()].sort()) {
    const line = lines.get(id)
    const raw = cart.freshnessDates?.[id] ?? line.freshnessDate ?? line.useBy?.date ?? line.useBy
    if (!validDate(raw)) return null
    map[id] = raw
  }
  return map
}

function cartLines(cart) {
  need(cart && Array.isArray(cart.lines) && int(cart.total), 'invalid_cart')
  const byId = new Map()
  for (const l of cart.lines) {
    need(
      text(l?.id) &&
        text(l.sku) &&
        text(l.pack) &&
        int(l.qty, 1, 999) &&
        int(l.unit) &&
        !byId.has(l.id),
      'invalid_cart',
    )
    byId.set(l.id, l)
  }
  return byId
}

// Approval binds to context, not just lines and total: a cart at another
// store, in another currency, for another destination/household, under a
// newer policy revision, with different dietary constraints, or with a
// different delivery method is not the cart the owner approved, however
// identical its lines look. Identity context and method sit outside
// tolerances, always. The slot alone may move, and only inside an
// owner-declared same-day window with fee and freshness bounded (see
// slotWindow above). quoteId/expires are deliberately excluded — a
// requote of the same cart gets fresh ones, and price movement is what
// tolerances and the drift budget already govern.
const APPROVAL_CONTEXT_KEYS = [
  'store',
  'currency',
  'destination',
  'household',
  'revision',
  'method',
  'dietaryConstraints',
]

// Assess a changed cart against the approved cart + owner tolerances.
// Outcomes: exact | within_owner_tolerance (visible, still may_pay=false,
// host must show the slip lines) | reapprove (stop). New/removed items,
// qty/pack changes, allergen-line changes, context changes and
// over-tolerance deltas always reapprove. Fees/discount changes count
// toward the total delta.
export function assessApprovalChange({
  approvedCart,
  changedCart,
  tolerances = ownerTolerances(),
} = {}) {
  const tol = ownerTolerances(tolerances)
  const before = cartLines(approvedCart),
    after = cartLines(changedCart)
  const totalDeltaCents = changedCart.total - approvedCart.total
  const changes = [],
    breaches = []
  for (const field of APPROVAL_CONTEXT_KEYS) {
    if (JSON.stringify(approvedCart[field]) !== JSON.stringify(changedCart[field]))
      breaches.push({
        id: null,
        kind: 'context_change',
        field,
        from: approvedCart[field] ?? null,
        to: changedCart[field] ?? null,
      })
  }
  // Slot: tolerable only as a conjunction — inside the owner window on
  // the approved day, fee movement within the drift budget, freshness
  // dates present and unchanged. Each failed condition is named.
  let toleratedSlotChange = null
  if (JSON.stringify(approvedCart.slot) !== JSON.stringify(changedCart.slot)) {
    const w = tol.slotWindow
    const from = parseSlot(approvedCart.slot)
    const to = parseSlot(changedCart.slot)
    const feeKnown = int(approvedCart.fees) && int(changedCart.fees)
    const feeDeltaCents = feeKnown ? changedCart.fees - approvedCart.fees : null
    const freshBefore = freshnessMap(approvedCart, before)
    const freshAfter = freshnessMap(changedCart, after)
    const reasons = []
    if (!w) reasons.push('no_owner_slot_window')
    if (!from || !to) reasons.push('slot_not_structured')
    else if (w) {
      if (to.date !== w.date || from.date !== w.date) reasons.push('slot_date_change')
      else if (to.start < w.earliest || to.end > w.latest) reasons.push('slot_outside_window')
    }
    if (!feeKnown) reasons.push('fee_unknown')
    else if (Math.abs(feeDeltaCents) > tol.maxCumulativeDriftCents)
      reasons.push('fee_over_drift_budget')
    if (!freshBefore || !freshAfter) reasons.push('freshness_unknown')
    else if (JSON.stringify(freshBefore) !== JSON.stringify(freshAfter))
      reasons.push('freshness_dates_changed')
    if (reasons.length)
      breaches.push({
        id: null,
        kind: 'context_change',
        field: 'slot',
        from: approvedCart.slot ?? null,
        to: changedCart.slot ?? null,
        reasons,
        feeDeltaCents,
      })
    else toleratedSlotChange = { from, to, window: w, feeDeltaCents }
  }
  const never = new Set(tol.neverTolerateIds)
  for (const id of new Set([...before.keys(), ...after.keys()])) {
    const a = before.get(id),
      b = after.get(id)
    if (!a || !b) {
      breaches.push({ id, kind: !a ? 'added' : 'removed' })
      continue
    }
    if (a.pack !== b.pack || a.qty !== b.qty) {
      breaches.push({ id, kind: 'pack_or_qty' })
      continue
    }
    const lineDeltaCents = (b.unit - a.unit) * a.qty
    const substituted = a.sku !== b.sku
    if (!substituted && lineDeltaCents === 0) continue
    changes.push({
      id,
      substituted,
      fromSku: a.sku,
      toSku: b.sku,
      pack: a.pack,
      qty: a.qty,
      lineDeltaCents,
    })
    if (never.has(id)) breaches.push({ id, kind: 'never_tolerate' })
    else if (substituted && !tol.allowSamePackSubstitute)
      breaches.push({ id, kind: 'substitute_not_tolerated' })
    else if (
      Math.abs(lineDeltaCents) >
      (substituted ? tol.maxSubstituteLineDeltaCents : tol.maxPriceChangeLineDeltaCents)
    )
      breaches.push({ id, kind: 'line_delta_over_tolerance' })
  }
  if (Math.abs(totalDeltaCents) > tol.maxTotalDeltaCents)
    breaches.push({ id: null, kind: 'total_delta_over_tolerance' })
  // Cumulative tolerated drift: absolute line drift plus any total movement
  // not explained by lines (fees/discounts). Netting off does not hide it:
  // +40c on ten lines and -40c on ten more is still €8 of unapproved drift.
  const lineDriftCents = changes.reduce((sum, c) => sum + Math.abs(c.lineDeltaCents), 0)
  const unexplainedCents = totalDeltaCents - changes.reduce((sum, c) => sum + c.lineDeltaCents, 0)
  // Fee/discount composition: offsetting changes (+500 fees, -500
  // discount, same total) are not "exact" — a voucher may be consumed.
  const composition = (field) => {
    const a = approvedCart[field],
      b = changedCart[field]
    if (a === undefined && b === undefined) return 0
    if (!int(a) || !int(b)) return null
    return b - a
  }
  const feeDelta = composition('fees')
  const discountDelta = composition('discount')
  const compositionCents =
    feeDelta === null || discountDelta === null
      ? null
      : Math.abs(feeDelta) + Math.abs(discountDelta)
  if (compositionCents === null)
    breaches.push({ id: null, kind: 'fee_discount_unknown' })
  else if (compositionCents > tol.maxCumulativeDriftCents)
    breaches.push({ id: null, kind: 'fee_discount_over_budget', feeDelta, discountDelta })
  const toleratedDriftCents =
    lineDriftCents + Math.abs(unexplainedCents) + (compositionCents ?? 0)
  const driftWithinBudget = toleratedDriftCents <= tol.maxCumulativeDriftCents
  if (!driftWithinBudget && (changes.length || totalDeltaCents !== 0))
    breaches.push({
      id: null,
      kind: 'cumulative_drift_over_budget',
      toleratedDriftCents,
      budgetCents: tol.maxCumulativeDriftCents,
    })
  const exact =
    !changes.length &&
    !breaches.length &&
    !toleratedSlotChange &&
    totalDeltaCents === 0 &&
    compositionCents === 0
  const outcome = exact ? 'exact' : breaches.length ? 'reapprove' : 'within_owner_tolerance'
  const toleranceName = (c) =>
    never.has(c.id)
      ? 'never-tolerate line'
      : c.substituted
        ? 'same-pack substitute tolerance'
        : 'line price tolerance'
  return {
    outcome,
    totalDeltaCents,
    changes,
    breaches,
    toleratedSlotChange,
    tolerances: tol,
    toleratedDriftCents,
    cumulativeBudgetCents: tol.maxCumulativeDriftCents,
    driftWithinBudget,
    reasonCode: exact
      ? 'BSK-APR-EXACT'
      : outcome === 'reapprove'
        ? breaches.every((b) => b.kind === 'cumulative_drift_over_budget')
          ? 'BSK-APR-DRIFT-OVER-BUDGET'
          : 'BSK-APR-CHANGED-CART'
        : 'BSK-APR-WITHIN-TOLERANCE',
    slipLines: [
      ...breaches
        .filter((b) => b.kind === 'context_change')
        .map((b) =>
          b.field === 'slot'
            ? `Delivery slot changed: ${slotLabel(b.from)} → ${slotLabel(b.to)} — re-approve (${b.reasons.join(', ')})`
            : `Approval context changed: ${b.field} ${b.from} → ${b.to} — re-approve, identity context and method sit outside tolerances`,
        ),
      ...(toleratedSlotChange
        ? [
            `Delivery slot: ${slotLabel(toleratedSlotChange.from)} → ${slotLabel(toleratedSlotChange.to)} — inside your ${toleratedSlotChange.window.earliest}–${toleratedSlotChange.window.latest} window on ${toleratedSlotChange.window.date}, fee ${toleratedSlotChange.feeDeltaCents >= 0 ? '+' : ''}${formatCents(toleratedSlotChange.feeDeltaCents)} within drift budget, freshness dates unchanged — slot-window tolerance`,
          ]
        : []),
      ...(unexplainedCents !== 0
        ? [
            `Fees/discounts: ${unexplainedCents >= 0 ? '+' : ''}${formatCents(unexplainedCents)} — total movement not explained by line changes`,
          ]
        : []),
      ...changes.map(
        (c) =>
          `${c.id}: ${c.substituted ? `substitute ${c.fromSku} → ${c.toSku}, same pack ${c.pack}` : 'price change'} (${c.lineDeltaCents >= 0 ? '+' : ''}${formatCents(c.lineDeltaCents)}) — ${toleranceName(c)}`,
      ),
      ...(changes.length || totalDeltaCents !== 0 || toleratedSlotChange
        ? [
            `Total tolerated drift: ${formatCents(toleratedDriftCents)} of ${formatCents(tol.maxCumulativeDriftCents)} cumulative budget${driftWithinBudget ? '' : ' — over budget, re-approve'}`,
          ]
        : []),
    ],
    may_pay: false,
  }
}

// In-context tolerance proposals: nobody knows their tolerance for a
// substitution until the substitution is in front of them, so Basket never
// asks for abstract tolerances upfront. It starts exact; when the owner has
// approved the same kind of change repeatedly, Basket proposes a standing
// tolerance grounded in that experience. Proposal only — never silently
// learned, one-tap accept, equally easy revoke (revokeTolerance), and
// never-tolerate (allergen) lines can never be proposed.
//
// Refinements (27 Dec 2026, peer-agent pressure test): evidence must be
// separated — approvals on distinct shops, with no rejection in between,
// because two approvals in one checkout only prove the owner wanted
// checkout finished. Thresholds are stakes-weighted: small price drift on
// an exact match needs 2 separated approvals; a brand/pack swap needs 3,
// because approving a substitute with no alternative is not preferring it.
// Proposals arrive post-shop, one at a time, never during checkout, and a
// decline suppresses re-proposal until the pattern materially changes.
// approvalHistory entries are host-held records of owner decisions:
// {kind, id, lineDeltaCents, shopId, decidedAt,
//  ownerApproved: true | ownerDecision: 'approved'|'rejected'}.
// Entries without a shopId count as one unknown shop. Anything not
// explicitly owner-approved is ignored as evidence (rejections reset the
// streak for that kind).
export function provenanceSlip({
  cart,
  provenance = [],
  now = Date.now(),
  maxAgeMs = 30 * 60 * 1000,
} = {}) {
  const lines = cartLines(cart)
  need(Array.isArray(provenance) && Number.isSafeInteger(now), 'invalid_provenance')
  const byId = new Map(provenance.map((p) => [p?.id, p]))
  const rows = [...lines.values()].map((l) => {
    const p = byId.get(l.id)
    const ok =
      p &&
      text(p.source) &&
      Number.isSafeInteger(p.checkedAt) &&
      p.checkedAt <= now &&
      ['exact', 'accepted_swap'].includes(p.match)
    const stale = ok && now - p.checkedAt > maxAgeMs
    return {
      id: l.id,
      sku: l.sku,
      unit: l.unit,
      qty: l.qty,
      source: ok ? p.source : null,
      checkedAt: ok ? p.checkedAt : null,
      match: ok ? p.match : 'unknown',
      status: !ok ? 'provenance_missing' : stale ? 'provenance_stale' : 'provenance_ok',
      may_pay: false,
    }
  })
  const flagged = rows.filter((r) => r.status !== 'provenance_ok')
  return {
    rows,
    flagged: flagged.map((r) => r.id),
    confident: flagged.length === 0,
    reasonCode: flagged.length ? 'BSK-EVD-PROVENANCE-GAP' : 'BSK-EVD-PROVENANCE-OK',
    text: [
      'Basket proof slip — provenance (may_pay=false)',
      ...rows.map(
        (r) =>
          `${r.id}: ${formatCents(r.unit)} × ${r.qty} · ${r.match}` +
          (r.source
            ? ` · source ${r.source} · checked ${new Date(r.checkedAt).toISOString()}`
            : ' · source unknown') +
          (r.status !== 'provenance_ok' ? ` · ⚠ ${r.status}` : ''),
      ),
      flagged.length
        ? 'Not confident proof: flagged lines lack fresh provenance. Verify before approving.'
        : 'All lines carry fresh provenance. Host-held record, not tamper-proof.',
    ].join('\n'),
    may_pay: false,
  }
}

// Stale-HAVE decay: confidence decays with age inside the freshness window
// (high→medium after half, →low/stale at the window). Decayed evidence can
// only ask, never suggest a skip — contested truth must surface, not theatre.
export function decayStockCandidates(candidates = [], now = Date.now(), { freshnessMs } = {}) {
  const { candidates: valid, excluded } = validateStockCandidates(candidates, now)
  const rank = { high: 2, medium: 1, low: 0 }
  const decayed = valid.map((c) => {
    const window = freshnessMs?.[c.location] ?? STOCK_FRESHNESS_MS[c.location]
    const ageMs = now - c.observedAt
    const fraction = window > 0 ? ageMs / window : 1
    const steps = fraction >= 1 ? 2 : fraction >= 0.5 ? 1 : 0
    const level = Math.max(0, rank[c.confidence] - steps)
    const effectiveConfidence = ['low', 'medium', 'high'][level]
    const stale = fraction >= 1
    return {
      ...c,
      ageMs,
      freshnessFraction: Math.round(fraction * 1000) / 1000,
      effectiveConfidence,
      stale,
      action: steps > 0 || stale || effectiveConfidence === 'low' ? 'ask' : 'show',
      canSuggestSkip: false, // decay view alone never skips; confirm flow decides
      reasonCode: stale ? 'BSK-STK-STALE' : steps ? 'BSK-STK-DECAYED' : 'BSK-STK-COVER-CANDIDATE',
      may_pay: false,
    }
  })
  return {
    candidates: decayed,
    excluded,
    needsRecheck: decayed.filter((c) => c.action === 'ask').map((c) => c.candidateId),
    may_pay: false,
  }
}

// No-login adversarial demo: fictional, no install/account/data. Catches a
// mistake a plain prompt misses (duplicate + already-owned), then refuses
// silently proceeding on a one-cent change and an equal-total swap.
export function adversarialDemo(now = Date.now()) {
  const fixture = demo(now)
  const plan = planShop(fixture, now)
  const cart = plan.recommendation
  const merged = mergeRequests({
    requests: [
      { actor: 'parent-a', id: 'whole-milk', requestId: 'demo-1', qty: 2, pack: '2L' },
      { actor: 'parent-b', id: 'whole-milk', requestId: 'demo-2', qty: 2, pack: '2L' },
    ],
  })
  const milk = cart.lines.find((l) => l.id === 'whole-milk')
  const centChange = structuredClone(cart)
  centChange.lines[0].unit += 1
  centChange.total += 1
  const equalSwap = structuredClone(cart)
  equalSwap.lines[0].sku = 'own-brand-swap' // same total, different product
  const centVerdict = assessApprovalChange({ approvedCart: cart, changedCart: centChange })
  const swapVerdict = assessApprovalChange({ approvedCart: cart, changedCart: equalSwap })
  const have = decayStockCandidates(
    [
      {
        candidateId: 'demo-milk',
        itemId: 'whole-milk',
        rawLabel: 'milk',
        pack: '2L',
        qtyEstimate: 2,
        qtyBasis: 'counted',
        location: 'fridge',
        confidence: 'high',
        source: 'note',
        evidenceRef: 'demo',
        observedAt: now - 3 * 60 * 60 * 1000,
      },
    ],
    now,
  )
  return {
    fictional: true,
    loginRequired: false,
    installRequired: false,
    alreadyHave: ['whole-milk (note, 3h old — decayed, recheck before skipping)'],
    duplicate: {
      flagged: merged.status === 'needs_owner_resolution',
      wouldHaveCostCents: milk.unit * milk.qty,
      quantitiesSummed: false,
    },
    useFirst: 'chicken (fictional use-by soonest)',
    exactTotalCents: cart.total,
    store: cart.store,
    refusals: [
      {
        attack: 'one_cent_change',
        outcome: centVerdict.outcome,
        reasonCode: centVerdict.reasonCode,
      },
      {
        attack: 'equal_total_swap',
        outcome: swapVerdict.outcome,
        reasonCode: swapVerdict.reasonCode,
      },
    ],
    staleHave: have.candidates.map((c) => ({
      id: c.itemId,
      effectiveConfidence: c.effectiveConfidence,
      action: c.action,
    })),
    text: [
      'Basket demo — fictional, no login, no install (may_pay=false)',
      `Already have: whole-milk (decayed evidence — Basket asks, never skips silently)`,
      `Duplicate caught: milk added twice, quantities not summed (would have cost ${formatCents(milk.unit * milk.qty)} extra)`,
      `Exact total to approve: ${formatCents(cart.total)} at ${cart.store}`,
      `Adversarial: +1 cent → ${centVerdict.outcome}; equal-total swap → ${swapVerdict.outcome}. Judgement, not prompts.`,
    ].join('\n'),
    may_pay: false,
  }
}
