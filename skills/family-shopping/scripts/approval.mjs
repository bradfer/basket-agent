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
export function ownerTolerances({maxTotalDeltaCents = 0,
  maxLineDeltaCents = 0, allowSamePackSubstitute = false,
  maxCumulativeDriftCents = maxTotalDeltaCents,
  neverTolerateIds = []} = {}) {
  need(int(maxTotalDeltaCents, 0, 100000) && int(maxLineDeltaCents, 0, 100000) &&
    int(maxCumulativeDriftCents, 0, 100000),
    'invalid_tolerances')
  need(typeof allowSamePackSubstitute === 'boolean' &&
    Array.isArray(neverTolerateIds) && neverTolerateIds.every(text),
    'invalid_tolerances')
  return Object.freeze({schema: TOLERANCE_SCHEMA, maxTotalDeltaCents,
    maxLineDeltaCents, allowSamePackSubstitute, maxCumulativeDriftCents,
    neverTolerateIds: Object.freeze([...new Set(neverTolerateIds)]),
    ownerSet: true, may_pay: false})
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

// Assess a changed cart against the approved cart + owner tolerances.
// Outcomes: exact | within_owner_tolerance (visible, still may_pay=false,
// host must show the slip lines) | reapprove (stop). New/removed items,
// qty/pack changes, allergen-line changes and over-tolerance deltas always
// reapprove. Fees/discount changes count toward the total delta.
export function assessApprovalChange({approvedCart, changedCart,
  tolerances = ownerTolerances()} = {}) {
  const tol = ownerTolerances(tolerances)
  const before = cartLines(approvedCart), after = cartLines(changedCart)
  const totalDeltaCents = changedCart.total - approvedCart.total
  const changes = [], breaches = []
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
  const exact = !changes.length && !breaches.length && totalDeltaCents === 0
  const outcome = exact ? 'exact'
    : breaches.length ? 'reapprove' : 'within_owner_tolerance'
  const toleranceName = c => never.has(c.id) ? 'never-tolerate line'
    : c.substituted ? 'same-pack substitute tolerance'
    : 'line price tolerance'
  return {outcome, totalDeltaCents, changes, breaches, tolerances: tol,
    toleratedDriftCents, cumulativeBudgetCents: tol.maxCumulativeDriftCents,
    driftWithinBudget,
    reasonCode: exact ? 'BSK-APR-EXACT'
      : outcome === 'reapprove'
        ? breaches.every(b => b.kind === 'cumulative_drift_over_budget')
          ? 'BSK-APR-DRIFT-OVER-BUDGET' : 'BSK-APR-CHANGED-CART'
      : 'BSK-APR-WITHIN-TOLERANCE',
    slipLines: [...changes.map(c =>
      `${c.id}: ${c.substituted ? `substitute ${c.fromSku} → ${c.toSku}, same pack ${c.pack}` : 'price change'} (${c.lineDeltaCents >= 0 ? '+' : ''}${formatCents(c.lineDeltaCents)}) — ${toleranceName(c)}`),
    ...(changes.length || totalDeltaCents !== 0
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
// approvalHistory entries are host-held records of owner decisions:
// {kind: 'same_pack_substitute'|'price_change', id, lineDeltaCents,
//  ownerApproved: true}. Anything not explicitly owner-approved is ignored.
const TOLERANCE_KINDS = ['same_pack_substitute', 'price_change']
export function proposeTolerances({approvalHistory = [],
  tolerances = ownerTolerances(), minApprovals = 2} = {}) {
  const tol = ownerTolerances(tolerances)
  need(Array.isArray(approvalHistory) && int(minApprovals, 2, 10),
    'invalid_tolerance_proposal')
  const never = new Set(tol.neverTolerateIds)
  const proposals = []
  for (const kind of TOLERANCE_KINDS) {
    const accepted = approvalHistory.filter(h => h?.kind === kind &&
      h.ownerApproved === true && text(h.id) && !never.has(h.id) &&
      Number.isSafeInteger(h.lineDeltaCents))
    if (accepted.length < minApprovals) continue
    const maxObservedCents = Math.max(...accepted.map(h =>
      Math.abs(h.lineDeltaCents)))
    // Already covered by a standing tolerance: nothing to propose.
    if (tol.maxLineDeltaCents >= maxObservedCents &&
      (kind === 'price_change' || tol.allowSamePackSubstitute)) continue
    const proposedTolerances = ownerTolerances({...tol,
      maxLineDeltaCents: Math.max(tol.maxLineDeltaCents, maxObservedCents),
      allowSamePackSubstitute: tol.allowSamePackSubstitute ||
        kind === 'same_pack_substitute'})
    const what = kind === 'same_pack_substitute'
      ? `same-pack substitutions up to ${formatCents(maxObservedCents)} per line`
      : `line price changes up to ${formatCents(maxObservedCents)} per line`
    proposals.push({kind, evidenceCount: accepted.length,
      maxObservedCents, proposedTolerances,
      prompt: `You've accepted this ${kind === 'same_pack_substitute' ? 'swap' : 'price change'} ${accepted.length} times. Allow ${what} without asking, shown on the slip each time and counted against your ${formatCents(tol.maxCumulativeDriftCents)} cumulative drift budget?`,
      acceptAction: 'owner_tap', revokeAction: 'owner_tap',
      silentlyLearned: false, reasonCode: 'BSK-APR-TOLERANCE-PROPOSED',
      may_pay: false})
  }
  return {proposals, tolerances: tol, may_pay: false}
}

// Accepting is an owner decision, recorded as a standing tolerance the host
// holds. Basket persists nothing itself.
export function acceptToleranceProposal({proposal, ownerConfirmed = false,
  now = Date.now()} = {}) {
  need(ownerConfirmed === true, 'owner_only')
  need(proposal && TOLERANCE_KINDS.includes(proposal.kind) &&
    Number.isSafeInteger(now), 'invalid_tolerance_proposal')
  return {tolerances: ownerTolerances(proposal.proposedTolerances),
    standing: {kind: proposal.kind, acceptedAt: now, lastReviewedAt: now,
      uses: 0, lastUsedAt: null},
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

// Standing tolerances are resurfaced for review after repeated use or time,
// so they do not become invisible standing permission. The slip keeps
// naming the tolerance used every time (assessApprovalChange slipLines).
export function recordToleranceUse({standing = [], kind,
  now = Date.now()} = {}) {
  need(Array.isArray(standing) && TOLERANCE_KINDS.includes(kind) &&
    Number.isSafeInteger(now), 'invalid_tolerance_proposal')
  return standing.map(s => s?.kind === kind
    ? {...s, uses: (int(s.uses) ? s.uses : 0) + 1, lastUsedAt: now} : s)
}

export function standingToleranceReview({standing = [], now = Date.now(),
  reviewAfterUses = 8, reviewAfterMs = 28 * 24 * 60 * 60 * 1000} = {}) {
  need(Array.isArray(standing) && Number.isSafeInteger(now) &&
    int(reviewAfterUses, 1, 1000) && int(reviewAfterMs, 1, 1e12),
    'invalid_tolerance_proposal')
  const due = standing.filter(s => s && TOLERANCE_KINDS.includes(s.kind) &&
    ((int(s.uses) && s.uses >= reviewAfterUses) ||
      (Number.isSafeInteger(s.lastReviewedAt) &&
        now - s.lastReviewedAt >= reviewAfterMs)))
    .map(s => ({kind: s.kind, uses: int(s.uses) ? s.uses : 0,
      prompt: `Still allow ${s.kind === 'same_pack_substitute' ? 'same-pack substitutions' : 'line price changes'} without asking? Used ${int(s.uses) ? s.uses : 0} times since you last reviewed it. Keep or revoke — either is one tap.`,
      actions: ['keep', 'revoke'],
      reasonCode: 'BSK-APR-TOLERANCE-REVIEW', may_pay: false}))
  return {due, may_pay: false}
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
