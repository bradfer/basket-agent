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
import {demo} from './demo.mjs'
import {planShop, mergeRequests} from './core.mjs'
import {validateStockCandidates, STOCK_FRESHNESS_MS} from './stock-candidates.mjs'
import {formatCents} from './reason-codes.mjs'

const text = x => typeof x === 'string' && x.trim().length > 0 && x.length <= 180
const int = (n, lo = 0, hi = 1e8) => Number.isSafeInteger(n) && n >= lo && n <= hi
const need = (ok, code) => { if (!ok) throw Error(code) }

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
const validDate = d => typeof d === 'string' && DATE_RE.test(d) &&
  !Number.isNaN(Date.parse(`${d}T00:00:00Z`)) &&
  new Date(`${d}T00:00:00Z`).toISOString().slice(0, 10) === d
const validTime = t => typeof t === 'string' && TIME_RE.test(t)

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
  return w === null || (w && typeof w === 'object' &&
    Object.keys(w).every(k => ['date', 'earliest', 'latest'].includes(k)) &&
    validDate(w.date) && validTime(w.earliest) && validTime(w.latest) &&
    w.earliest < w.latest)
}

export function ownerTolerances({maxTotalDeltaCents = 0,
  maxLineDeltaCents = 0, allowSamePackSubstitute = false,
  maxCumulativeDriftCents = maxTotalDeltaCents,
  neverTolerateIds = [], slotWindow = null} = {}) {
  need(int(maxTotalDeltaCents, 0, 100000) && int(maxLineDeltaCents, 0, 100000) &&
    int(maxCumulativeDriftCents, 0, 100000),
    'invalid_tolerances')
  need(typeof allowSamePackSubstitute === 'boolean' &&
    Array.isArray(neverTolerateIds) && neverTolerateIds.every(text) &&
    validSlotWindow(slotWindow),
    'invalid_tolerances')
  return Object.freeze({schema: TOLERANCE_SCHEMA, maxTotalDeltaCents,
    maxLineDeltaCents, allowSamePackSubstitute, maxCumulativeDriftCents,
    neverTolerateIds: Object.freeze([...new Set(neverTolerateIds)]),
    slotWindow: slotWindow ? Object.freeze({date: slotWindow.date,
      earliest: slotWindow.earliest, latest: slotWindow.latest}) : null,
    ownerSet: true, may_pay: false})
}

function parseSlot(slot) {
  if (!slot || typeof slot !== 'object') return null
  const {date, start, end} = slot
  return validDate(date) && validTime(start) && validTime(end) &&
    start < end ? {date, start, end} : null
}
const slotLabel = slot => {
  const p = parseSlot(slot)
  return p ? `${p.date} ${p.start}–${p.end}` : String(slot ?? 'none')
}

// Freshness evidence must cover every line, from cart.freshnessDates
// ({lineId: 'YYYY-MM-DD'}) or a per-line freshnessDate/useBy. Missing
// evidence is not "unchanged" — it is unverifiable, so it re-approves.
function freshnessMap(cart, lines) {
  const map = {}
  for (const id of lines.keys()) {
    const line = lines.get(id)
    const raw = cart.freshnessDates?.[id] ?? line.freshnessDate ??
      line.useBy?.date ?? line.useBy
    if (!validDate(raw)) return null
    map[id] = raw
  }
  return map
}

function cartLines(cart) {
  need(cart && Array.isArray(cart.lines) && int(cart.total), 'invalid_cart')
  const byId = new Map()
  for (const l of cart.lines) {
    need(text(l?.id) && text(l.sku) && text(l.pack) && int(l.qty, 1, 999) &&
      int(l.unit) && !byId.has(l.id), 'invalid_cart')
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
const APPROVAL_CONTEXT_KEYS = ['store', 'currency', 'destination',
  'household', 'revision', 'method', 'dietaryConstraints']

// Assess a changed cart against the approved cart + owner tolerances.
// Outcomes: exact | within_owner_tolerance (visible, still may_pay=false,
// host must show the slip lines) | reapprove (stop). New/removed items,
// qty/pack changes, allergen-line changes, context changes and
// over-tolerance deltas always reapprove. Fees/discount changes count
// toward the total delta.
export function assessApprovalChange({approvedCart, changedCart,
  tolerances = ownerTolerances()} = {}) {
  const tol = ownerTolerances(tolerances)
  const before = cartLines(approvedCart), after = cartLines(changedCart)
  const totalDeltaCents = changedCart.total - approvedCart.total
  const changes = [], breaches = []
  for (const field of APPROVAL_CONTEXT_KEYS) {
    if (JSON.stringify(approvedCart[field]) !==
        JSON.stringify(changedCart[field]))
      breaches.push({id: null, kind: 'context_change', field,
        from: approvedCart[field] ?? null, to: changedCart[field] ?? null})
  }
  // Slot: tolerable only as a conjunction — inside the owner window on
  // the approved day, fee movement within the drift budget, freshness
  // dates present and unchanged. Each failed condition is named.
  let toleratedSlotChange = null
  if (JSON.stringify(approvedCart.slot) !==
      JSON.stringify(changedCart.slot)) {
    const w = tol.slotWindow
    const from = parseSlot(approvedCart.slot)
    const to = parseSlot(changedCart.slot)
    const feeKnown = int(approvedCart.fees) && int(changedCart.fees)
    const feeDeltaCents = feeKnown
      ? changedCart.fees - approvedCart.fees : null
    const freshBefore = freshnessMap(approvedCart, before)
    const freshAfter = freshnessMap(changedCart, after)
    const reasons = []
    if (!w) reasons.push('no_owner_slot_window')
    if (!from || !to) reasons.push('slot_not_structured')
    else if (w) {
      if (to.date !== w.date || from.date !== w.date)
        reasons.push('slot_date_change')
      else if (to.start < w.earliest || to.end > w.latest)
        reasons.push('slot_outside_window')
    }
    if (!feeKnown) reasons.push('fee_unknown')
    else if (Math.abs(feeDeltaCents) > tol.maxCumulativeDriftCents)
      reasons.push('fee_over_drift_budget')
    if (!freshBefore || !freshAfter) reasons.push('freshness_unknown')
    else if (JSON.stringify(freshBefore) !== JSON.stringify(freshAfter))
      reasons.push('freshness_dates_changed')
    if (reasons.length)
      breaches.push({id: null, kind: 'context_change', field: 'slot',
        from: approvedCart.slot ?? null, to: changedCart.slot ?? null,
        reasons, feeDeltaCents})
    else toleratedSlotChange = {from, to, window: w, feeDeltaCents}
  }
  const never = new Set(tol.neverTolerateIds)
  for (const id of new Set([...before.keys(), ...after.keys()])) {
    const a = before.get(id), b = after.get(id)
    if (!a || !b) { breaches.push({id, kind: !a ? 'added' : 'removed'}); continue }
    if (a.pack !== b.pack || a.qty !== b.qty) {
      breaches.push({id, kind: 'pack_or_qty'}); continue
    }
    const lineDeltaCents = (b.unit - a.unit) * a.qty
    const substituted = a.sku !== b.sku
    if (!substituted && lineDeltaCents === 0) continue
    changes.push({id, substituted, fromSku: a.sku, toSku: b.sku,
      pack: a.pack, qty: a.qty, lineDeltaCents})
    if (never.has(id)) breaches.push({id, kind: 'never_tolerate'})
    else if (substituted && !tol.allowSamePackSubstitute)
      breaches.push({id, kind: 'substitute_not_tolerated'})
    else if (Math.abs(lineDeltaCents) > tol.maxLineDeltaCents)
      breaches.push({id, kind: 'line_delta_over_tolerance'})
  }
  if (Math.abs(totalDeltaCents) > tol.maxTotalDeltaCents)
    breaches.push({id: null, kind: 'total_delta_over_tolerance'})
  // Cumulative tolerated drift: absolute line drift plus any total movement
  // not explained by lines (fees/discounts). Netting off does not hide it:
  // +40c on ten lines and -40c on ten more is still €8 of unapproved drift.
  const lineDriftCents = changes.reduce((sum, c) =>
    sum + Math.abs(c.lineDeltaCents), 0)
  const unexplainedCents = totalDeltaCents -
    changes.reduce((sum, c) => sum + c.lineDeltaCents, 0)
  const toleratedDriftCents = lineDriftCents + Math.abs(unexplainedCents)
  const driftWithinBudget =
    toleratedDriftCents <= tol.maxCumulativeDriftCents
  if (!driftWithinBudget && (changes.length || totalDeltaCents !== 0))
    breaches.push({id: null, kind: 'cumulative_drift_over_budget',
      toleratedDriftCents, budgetCents: tol.maxCumulativeDriftCents})
  const exact = !changes.length && !breaches.length &&
    !toleratedSlotChange && totalDeltaCents === 0
  const outcome = exact ? 'exact'
    : breaches.length ? 'reapprove' : 'within_owner_tolerance'
  const toleranceName = c => never.has(c.id) ? 'never-tolerate line'
    : c.substituted ? 'same-pack substitute tolerance'
    : 'line price tolerance'
  return {outcome, totalDeltaCents, changes, breaches, toleratedSlotChange,
    tolerances: tol,
    toleratedDriftCents, cumulativeBudgetCents: tol.maxCumulativeDriftCents,
    driftWithinBudget,
    reasonCode: exact ? 'BSK-APR-EXACT'
      : outcome === 'reapprove'
        ? breaches.every(b => b.kind === 'cumulative_drift_over_budget')
          ? 'BSK-APR-DRIFT-OVER-BUDGET' : 'BSK-APR-CHANGED-CART'
      : 'BSK-APR-WITHIN-TOLERANCE',
    slipLines: [...breaches.filter(b => b.kind === 'context_change').map(b =>
      b.field === 'slot'
        ? `Delivery slot changed: ${slotLabel(b.from)} → ${slotLabel(b.to)} — re-approve (${b.reasons.join(', ')})`
        : `Approval context changed: ${b.field} ${b.from} → ${b.to} — re-approve, identity context and method sit outside tolerances`),
    ...(toleratedSlotChange
      ? [`Delivery slot: ${slotLabel(toleratedSlotChange.from)} → ${slotLabel(toleratedSlotChange.to)} — inside your ${toleratedSlotChange.window.earliest}–${toleratedSlotChange.window.latest} window on ${toleratedSlotChange.window.date}, fee ${toleratedSlotChange.feeDeltaCents >= 0 ? '+' : ''}${formatCents(toleratedSlotChange.feeDeltaCents)} within drift budget, freshness dates unchanged — slot-window tolerance`]
      : []),
    ...changes.map(c =>
      `${c.id}: ${c.substituted ? `substitute ${c.fromSku} → ${c.toSku}, same pack ${c.pack}` : 'price change'} (${c.lineDeltaCents >= 0 ? '+' : ''}${formatCents(c.lineDeltaCents)}) — ${toleranceName(c)}`),
    ...(changes.length || totalDeltaCents !== 0 || toleratedSlotChange
      ? [`Total tolerated drift: ${formatCents(toleratedDriftCents)} of ${formatCents(tol.maxCumulativeDriftCents)} cumulative budget${driftWithinBudget ? '' : ' — over budget, re-approve'}`]
      : [])],
    may_pay: false}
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
const TOLERANCE_KINDS = ['same_pack_substitute', 'price_change']
export const TOLERANCE_PROPOSAL_THRESHOLDS = Object.freeze({
  price_change: 2, same_pack_substitute: 3})

function separatedEvidence(approvalHistory, kind, never) {
  const rows = approvalHistory
    .map((h, i) => ({h, i}))
    .filter(({h}) => h?.kind === kind && text(h.id) && !never.has(h.id) &&
      Number.isSafeInteger(h.lineDeltaCents) &&
      (h.ownerApproved === true || h.ownerDecision === 'approved' ||
        h.ownerDecision === 'rejected'))
    .sort((a, b) => (a.h.decidedAt ?? a.i) - (b.h.decidedAt ?? b.i))
  let streak = []
  for (const {h} of rows) {
    if (h.ownerDecision === 'rejected') { streak = []; continue }
    streak.push(h)
  }
  const shops = new Map()
  for (const h of streak) {
    const shop = text(h.shopId) ? h.shopId : '__unknown_shop__'
    const prev = shops.get(shop)
    if (!prev || Math.abs(h.lineDeltaCents) > Math.abs(prev.lineDeltaCents))
      shops.set(shop, h)
  }
  return [...shops.values()]
}

export function proposeTolerances({approvalHistory = [],
  tolerances = ownerTolerances(), thresholds = {},
  phase = 'post_shop', declinedProposals = []} = {}) {
  const tol = ownerTolerances(tolerances)
  need(Array.isArray(approvalHistory) && Array.isArray(declinedProposals) &&
    ['post_shop', 'checkout'].includes(phase),
    'invalid_tolerance_proposal')
  // Never propose during checkout: approval fatigue is highest exactly
  // when the owner just wants to finish.
  if (phase === 'checkout')
    return {proposals: [], deferred: [...TOLERANCE_KINDS],
      deferredReason: 'post_shop_only', tolerances: tol, may_pay: false}
  const never = new Set(tol.neverTolerateIds)
  const candidates = []
  for (const kind of TOLERANCE_KINDS) {
    const threshold = thresholds[kind] ??
      TOLERANCE_PROPOSAL_THRESHOLDS[kind]
    need(int(threshold, 2, 10), 'invalid_tolerance_proposal')
    const evidence = separatedEvidence(approvalHistory, kind, never)
    if (evidence.length < threshold) continue
    const maxObservedCents = Math.max(...evidence.map(h =>
      Math.abs(h.lineDeltaCents)))
    if (tol.maxLineDeltaCents >= maxObservedCents &&
      (kind === 'price_change' || tol.allowSamePackSubstitute)) continue
    // Decline suppression: do not nag. Re-propose only when the pattern
    // materially changes — at least two more separated shops of evidence,
    // or a larger observed drift than the owner declined.
    const declined = declinedProposals.find(d => d?.kind === kind)
    if (declined &&
      evidence.length < (declined.evidenceCount ?? 0) + 2 &&
      maxObservedCents <= (declined.maxObservedCents ?? 0)) continue
    const proposedTolerances = ownerTolerances({...tol,
      maxLineDeltaCents: Math.max(tol.maxLineDeltaCents, maxObservedCents),
      allowSamePackSubstitute: tol.allowSamePackSubstitute ||
        kind === 'same_pack_substitute'})
    const what = kind === 'same_pack_substitute'
      ? `same-pack substitutions up to ${formatCents(maxObservedCents)} per line`
      : `line price changes up to ${formatCents(maxObservedCents)} per line`
    candidates.push({kind, evidenceCount: evidence.length, threshold,
      separatedShops: evidence.length, maxObservedCents,
      proposedTolerances, timing: 'post_shop',
      prompt: `You've accepted this ${kind === 'same_pack_substitute' ? 'swap' : 'price change'} on ${evidence.length} separate shops. Allow ${what} without asking, shown on the slip each time and counted against your ${formatCents(tol.maxCumulativeDriftCents)} cumulative drift budget?`,
      acceptAction: 'owner_tap', revokeAction: 'owner_tap',
      declineAction: 'owner_tap',
      silentlyLearned: false, reasonCode: 'BSK-APR-TOLERANCE-PROPOSED',
      may_pay: false})
  }
  // One proposal at a time: strongest evidence ratio first, rest deferred.
  candidates.sort((a, b) =>
    b.evidenceCount / b.threshold - a.evidenceCount / a.threshold)
  return {proposals: candidates.slice(0, 1),
    deferred: candidates.slice(1).map(c => c.kind),
    tolerances: tol, may_pay: false}
}

// Declining is recorded by the host so Basket does not nag; the record
// carries the evidence fingerprint suppression compares against.
export function declineToleranceProposal({proposal, ownerConfirmed = false,
  now = Date.now()} = {}) {
  need(ownerConfirmed === true, 'owner_only')
  need(proposal && TOLERANCE_KINDS.includes(proposal.kind) &&
    Number.isSafeInteger(now), 'invalid_tolerance_proposal')
  return {declined: {kind: proposal.kind, declinedAt: now,
      evidenceCount: proposal.evidenceCount ?? 0,
      maxObservedCents: proposal.maxObservedCents ?? 0},
    reasonCode: 'BSK-APR-TOLERANCE-DECLINED', may_pay: false}
}

// Accepting is an owner decision, recorded as a standing tolerance the host
// holds, with a context snapshot so later context change can resurface it.
// Basket persists nothing itself.
export function acceptToleranceProposal({proposal, ownerConfirmed = false,
  now = Date.now(), context = null} = {}) {
  need(ownerConfirmed === true, 'owner_only')
  need(proposal && TOLERANCE_KINDS.includes(proposal.kind) &&
    Number.isSafeInteger(now), 'invalid_tolerance_proposal')
  const tolerances = ownerTolerances(proposal.proposedTolerances)
  return {tolerances,
    standing: {kind: proposal.kind, acceptedAt: now, lastReviewedAt: now,
      uses: 0, lastUsedAt: null, driftSinceReviewCents: 0,
      nearLimitCount: 0, driftBudgetCents: tolerances.maxCumulativeDriftCents,
      context},
    reasonCode: 'BSK-APR-TOLERANCE-PROPOSED', may_pay: false}
}

// Revoke is as easy as accept: one owner tap returns that kind to exact.
export function revokeTolerance({tolerances = ownerTolerances(), kind} = {}) {
  const tol = ownerTolerances(tolerances)
  need(TOLERANCE_KINDS.includes(kind), 'invalid_tolerance_proposal')
  return {tolerances: ownerTolerances({...tol,
      allowSamePackSubstitute: kind === 'same_pack_substitute'
        ? false : tol.allowSamePackSubstitute,
      maxLineDeltaCents: kind === 'price_change'
        ? 0 : tol.maxLineDeltaCents}),
    revoked: kind, reasonCode: 'BSK-APR-TOLERANCE-REVOKED', may_pay: false}
}

// Standing tolerances resurface drift-led, with time as backstop — not the
// other way round. recordToleranceUse accumulates the gross drift the
// tolerance actually consumed since last review and how often it nearly
// hit the per-basket limit; standingToleranceReview keys off that.
export function recordToleranceUse({standing = [], kind,
  now = Date.now(), driftCents = 0, budgetCents = null} = {}) {
  need(Array.isArray(standing) && TOLERANCE_KINDS.includes(kind) &&
    Number.isSafeInteger(now) && int(Math.abs(driftCents)),
    'invalid_tolerance_proposal')
  return standing.map(s => {
    if (s?.kind !== kind) return s
    const budget = budgetCents ?? s.driftBudgetCents ?? null
    const nearLimit = budget > 0 && Math.abs(driftCents) >= 0.8 * budget
    return {...s, uses: (int(s.uses) ? s.uses : 0) + 1, lastUsedAt: now,
      driftSinceReviewCents: (int(s.driftSinceReviewCents)
        ? s.driftSinceReviewCents : 0) + Math.abs(driftCents),
      nearLimitCount: (int(s.nearLimitCount) ? s.nearLimitCount : 0) +
        (nearLimit ? 1 : 0),
      ...(budget ? {driftBudgetCents: budget} : {})}
  })
}

const CONTEXT_KEYS = ['store', 'householdMembers', 'dietaryConstraints']
function contextChanged(standingContext, currentContext) {
  if (!standingContext || !currentContext) return []
  return CONTEXT_KEYS.filter(k => currentContext[k] !== undefined &&
    JSON.stringify(currentContext[k]) !==
      JSON.stringify(standingContext[k]))
}

// Due when: cumulative drift since review consumed a meaningful chunk of
// budget (default half), or the tolerance nearly hit its limit twice, or
// context changed (new store / household member / dietary constraint), or
// a long gap since it last fired, or the 28-day ceiling arrives. Pennies
// of drift at the ceiling fold into a monthly digest instead of a prompt,
// with a hard ceiling (default 56 days) so nothing hides forever. Legacy
// records without drift data keep the old uses/time triggers. Slip
// attention is deliberately not a signal: opening is not reading.
export function standingToleranceReview({standing = [], now = Date.now(),
  reviewAfterUses = 8, reviewAfterMs = 28 * 24 * 60 * 60 * 1000,
  hardCeilingMs = 56 * 24 * 60 * 60 * 1000,
  longGapMs = 56 * 24 * 60 * 60 * 1000,
  meaningfulDriftFraction = 0.5, penniesCents = 10,
  currentContext = null} = {}) {
  need(Array.isArray(standing) && Number.isSafeInteger(now) &&
    int(reviewAfterUses, 1, 1000) && int(reviewAfterMs, 1, 1e12),
    'invalid_tolerance_proposal')
  const due = [], digest = []
  for (const s of standing) {
    if (!s || !TOLERANCE_KINDS.includes(s.kind)) continue
    const uses = int(s.uses) ? s.uses : 0
    const drift = int(s.driftSinceReviewCents)
      ? s.driftSinceReviewCents : null
    const budget = int(s.driftBudgetCents) && s.driftBudgetCents > 0
      ? s.driftBudgetCents : null
    const ageMs = Number.isSafeInteger(s.lastReviewedAt)
      ? now - s.lastReviewedAt : 0
    const changed = contextChanged(s.context, currentContext)
    const longGap = Number.isSafeInteger(s.lastUsedAt) &&
      now - s.lastUsedAt >= longGapMs
    const reasons = []
    if (changed.length) reasons.push(`context_change:${changed.join(',')}`)
    if (longGap) reasons.push('long_gap')
    if (drift !== null && budget &&
      drift >= meaningfulDriftFraction * budget)
      reasons.push('meaningful_drift')
    if ((s.nearLimitCount ?? 0) >= 2) reasons.push('near_limit_repeated')
    if (drift === null && uses >= reviewAfterUses)
      reasons.push('repeated_use')
    if (ageMs >= hardCeilingMs) reasons.push('hard_ceiling')
    else if (ageMs >= reviewAfterMs) {
      if (drift !== null && drift <= penniesCents && !changed.length)
        digest.push({kind: s.kind, uses, driftSinceReviewCents: drift,
          reason: 'pennies_digest', may_pay: false})
      else reasons.push('review_ceiling')
    }
    if (!reasons.length) continue
    due.push({kind: s.kind, uses, driftSinceReviewCents: drift, reasons,
      prompt: `Still allow ${s.kind === 'same_pack_substitute' ? 'same-pack substitutions' : 'line price changes'} without asking? Used ${uses} times${drift !== null ? `, ${formatCents(drift)} of drift` : ''} since you last reviewed it. Keep or revoke — either is one tap.`,
      actions: ['keep', 'revoke'],
      reasonCode: 'BSK-APR-TOLERANCE-REVIEW', may_pay: false})
  }
  return {due, digest, may_pay: false}
}

// Provenance slip: proof is only as good as host inputs. Each line states
// where its price came from, when checked, exact match vs accepted swap.
// Missing/stale provenance is flagged, never presented as confident proof.
export function provenanceSlip({cart, provenance = [], now = Date.now(),
  maxAgeMs = 30 * 60 * 1000} = {}) {
  const lines = cartLines(cart)
  need(Array.isArray(provenance) && Number.isSafeInteger(now), 'invalid_provenance')
  const byId = new Map(provenance.map(p => [p?.id, p]))
  const rows = [...lines.values()].map(l => {
    const p = byId.get(l.id)
    const ok = p && text(p.source) && Number.isSafeInteger(p.checkedAt) &&
      p.checkedAt <= now && ['exact', 'accepted_swap'].includes(p.match)
    const stale = ok && now - p.checkedAt > maxAgeMs
    return {id: l.id, sku: l.sku, unit: l.unit, qty: l.qty,
      source: ok ? p.source : null, checkedAt: ok ? p.checkedAt : null,
      match: ok ? p.match : 'unknown',
      status: !ok ? 'provenance_missing' : stale ? 'provenance_stale' : 'provenance_ok',
      may_pay: false}
  })
  const flagged = rows.filter(r => r.status !== 'provenance_ok')
  return {rows, flagged: flagged.map(r => r.id),
    confident: flagged.length === 0,
    reasonCode: flagged.length ? 'BSK-EVD-PROVENANCE-GAP' : 'BSK-EVD-PROVENANCE-OK',
    text: ['Basket proof slip — provenance (may_pay=false)',
      ...rows.map(r => `${r.id}: ${formatCents(r.unit)} × ${r.qty} · ${r.match}` +
        (r.source ? ` · source ${r.source} · checked ${new Date(r.checkedAt).toISOString()}` : ' · source unknown') +
        (r.status !== 'provenance_ok' ? ` · ⚠ ${r.status}` : '')),
      flagged.length
        ? 'Not confident proof: flagged lines lack fresh provenance. Verify before approving.'
        : 'All lines carry fresh provenance. Host-held record, not tamper-proof.',
    ].join('\n'),
    may_pay: false}
}

// Stale-HAVE decay: confidence decays with age inside the freshness window
// (high→medium after half, →low/stale at the window). Decayed evidence can
// only ask, never suggest a skip — contested truth must surface, not theatre.
export function decayStockCandidates(candidates = [], now = Date.now(),
  {freshnessMs} = {}) {
  const {candidates: valid, excluded} = validateStockCandidates(candidates, now)
  const rank = {high: 2, medium: 1, low: 0}
  const decayed = valid.map(c => {
    const window = freshnessMs?.[c.location] ?? STOCK_FRESHNESS_MS[c.location]
    const ageMs = now - c.observedAt
    const fraction = window > 0 ? ageMs / window : 1
    const steps = fraction >= 1 ? 2 : fraction >= 0.5 ? 1 : 0
    const level = Math.max(0, rank[c.confidence] - steps)
    const effectiveConfidence = ['low', 'medium', 'high'][level]
    const stale = fraction >= 1
    return {...c, ageMs, freshnessFraction: Math.round(fraction * 1000) / 1000,
      effectiveConfidence, stale,
      action: stale || effectiveConfidence === 'low' ? 'ask' : 'show',
      canSuggestSkip: false, // decay view alone never skips; confirm flow decides
      reasonCode: stale ? 'BSK-STK-STALE' : steps ? 'BSK-STK-DECAYED' : 'BSK-STK-COVER-CANDIDATE',
      may_pay: false}
  })
  return {candidates: decayed, excluded,
    needsRecheck: decayed.filter(c => c.action === 'ask').map(c => c.candidateId),
    may_pay: false}
}

// No-login adversarial demo: fictional, no install/account/data. Catches a
// mistake a plain prompt misses (duplicate + already-owned), then refuses
// silently proceeding on a one-cent change and an equal-total swap.
export function adversarialDemo(now = Date.now()) {
  const fixture = demo(now)
  const plan = planShop(fixture, now)
  const cart = plan.recommendation
  const merged = mergeRequests({requests: [
    {actor: 'parent-a', id: 'whole-milk', requestId: 'demo-1', qty: 2, pack: '2L'},
    {actor: 'parent-b', id: 'whole-milk', requestId: 'demo-2', qty: 2, pack: '2L'},
  ]})
  const milk = cart.lines.find(l => l.id === 'whole-milk')
  const centChange = structuredClone(cart)
  centChange.lines[0].unit += 1; centChange.total += 1
  const equalSwap = structuredClone(cart)
  equalSwap.lines[0].sku = 'own-brand-swap' // same total, different product
  const centVerdict = assessApprovalChange({approvedCart: cart, changedCart: centChange})
  const swapVerdict = assessApprovalChange({approvedCart: cart, changedCart: equalSwap})
  const have = decayStockCandidates([
    {candidateId: 'demo-milk', itemId: 'whole-milk', rawLabel: 'milk',
      pack: '2L', qtyEstimate: 2, qtyBasis: 'counted', location: 'fridge',
      confidence: 'high', source: 'note', evidenceRef: 'demo',
      observedAt: now - 3 * 60 * 60 * 1000},
  ], now)
  return {fictional: true, loginRequired: false, installRequired: false,
    alreadyHave: ['whole-milk (note, 3h old — decayed, recheck before skipping)'],
    duplicate: {flagged: merged.status === 'needs_owner_resolution',
      wouldHaveCostCents: milk.unit * milk.qty, quantitiesSummed: false},
    useFirst: 'chicken (fictional use-by soonest)',
    exactTotalCents: cart.total, store: cart.store,
    refusals: [
      {attack: 'one_cent_change', outcome: centVerdict.outcome,
        reasonCode: centVerdict.reasonCode},
      {attack: 'equal_total_swap', outcome: swapVerdict.outcome,
        reasonCode: swapVerdict.reasonCode},
    ],
    staleHave: have.candidates.map(c => ({id: c.itemId,
      effectiveConfidence: c.effectiveConfidence, action: c.action})),
    text: [
      'Basket demo — fictional, no login, no install (may_pay=false)',
      `Already have: whole-milk (decayed evidence — Basket asks, never skips silently)`,
      `Duplicate caught: milk added twice, quantities not summed (would have cost ${formatCents(milk.unit * milk.qty)} extra)`,
      `Exact total to approve: ${formatCents(cart.total)} at ${cart.store}`,
      `Adversarial: +1 cent → ${centVerdict.outcome}; equal-total swap → ${swapVerdict.outcome}. Judgement, not prompts.`,
    ].join('\n'),
    may_pay: false}
}
