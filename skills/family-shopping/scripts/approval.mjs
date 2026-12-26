// Vamshi-feedback build (26 Dec 2026): approval fatigue is the core risk.
// Owner-set tolerances, provenance on the proof slip, stale-HAVE decay and a
// no-login adversarial demo. Host-only: no new MCP tool, may_pay=false.
// Tolerances are owner judgement set in advance, never agent improvisation:
// default is exact (zero tolerance), allergen-relevant lines never tolerate,
// and every tolerated change stays visible on the slip.
import {demo} from './demo.mjs'
import {planShop, mergeRequests} from './core.mjs'
import {validateStockCandidates, STOCK_FRESHNESS_MS} from './stock-candidates.mjs'
import {formatCents} from './reason-codes.mjs'

const text = x => typeof x === 'string' && x.trim().length > 0 && x.length <= 180
const int = (n, lo = 0, hi = 1e8) => Number.isSafeInteger(n) && n >= lo && n <= hi
const need = (ok, code) => { if (!ok) throw Error(code) }

export const TOLERANCE_SCHEMA = 'basket.approval-tolerances.v1'
// Exact by default: a one-cent change expires approval unless the owner
// pre-set a tolerance. Example owner setting: substitute same pack up to
// 50c/line, re-ask if total moves >200c, allergen lines never.
export function ownerTolerances({maxTotalDeltaCents = 0,
  maxLineDeltaCents = 0, allowSamePackSubstitute = false,
  neverTolerateIds = []} = {}) {
  need(int(maxTotalDeltaCents, 0, 100000) && int(maxLineDeltaCents, 0, 100000),
    'invalid_tolerances')
  need(typeof allowSamePackSubstitute === 'boolean' &&
    Array.isArray(neverTolerateIds) && neverTolerateIds.every(text),
    'invalid_tolerances')
  return Object.freeze({schema: TOLERANCE_SCHEMA, maxTotalDeltaCents,
    maxLineDeltaCents, allowSamePackSubstitute,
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
  const exact = !changes.length && !breaches.length && totalDeltaCents === 0
  const outcome = exact ? 'exact'
    : breaches.length ? 'reapprove' : 'within_owner_tolerance'
  return {outcome, totalDeltaCents, changes, breaches, tolerances: tol,
    reasonCode: exact ? 'BSK-APR-EXACT'
      : outcome === 'reapprove' ? 'BSK-APR-CHANGED-CART'
      : 'BSK-APR-WITHIN-TOLERANCE',
    slipLines: changes.map(c =>
      `${c.id}: ${c.substituted ? `substitute ${c.fromSku} → ${c.toSku}, same pack ${c.pack}` : 'price change'} (${c.lineDeltaCents >= 0 ? '+' : ''}${formatCents(c.lineDeltaCents)}) — ${never.has(c.id) ? 'never-tolerate line' : 'owner tolerance'}`),
    may_pay: false}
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
