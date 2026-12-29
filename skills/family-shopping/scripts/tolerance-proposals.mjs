// Standing-tolerance proposals, split from approval.mjs (audit 29 Dec 2026).
// Behaviour unchanged: proposals only after repeated separated owner
// approvals, never for allergen lines, cumulative drift budget, resurfacing.
import { ownerTolerances } from './approval.mjs'
import { formatCents } from './reason-codes.mjs'

const text = (x) => typeof x === 'string' && x.trim().length > 0 && x.length <= 180
const int = (n, lo = 0, hi = 1e8) => Number.isSafeInteger(n) && n >= lo && n <= hi
const need = (ok, code) => {
  if (!ok) throw Error(code)
}

const TOLERANCE_KINDS = ['same_pack_substitute', 'price_change']
export const TOLERANCE_PROPOSAL_THRESHOLDS = Object.freeze({
  price_change: 2,
  same_pack_substitute: 3,
})

function separatedEvidence(approvalHistory, kind, never) {
  const rows = approvalHistory
    .map((h, i) => ({ h, i }))
    .filter(
      ({ h }) =>
        h?.kind === kind &&
        text(h.id) &&
        !never.has(h.id) &&
        Number.isSafeInteger(h.lineDeltaCents) &&
        (h.ownerApproved === true ||
          h.ownerDecision === 'approved' ||
          h.ownerDecision === 'rejected'),
    )
    .sort((a, b) => (a.h.decidedAt ?? a.i) - (b.h.decidedAt ?? b.i))
  let streak = []
  for (const { h } of rows) {
    if (h.ownerDecision === 'rejected') {
      streak = []
      continue
    }
    streak.push(h)
  }
  const shops = new Map()
  for (const h of streak) {
    const shop = text(h.shopId) ? h.shopId : '__unknown_shop__'
    const prev = shops.get(shop)
    if (!prev || Math.abs(h.lineDeltaCents) > Math.abs(prev.lineDeltaCents)) shops.set(shop, h)
  }
  return [...shops.values()]
}

export function proposeTolerances({
  approvalHistory = [],
  tolerances = ownerTolerances(),
  thresholds = {},
  phase = 'post_shop',
  declinedProposals = [],
} = {}) {
  const tol = ownerTolerances(tolerances)
  need(
    Array.isArray(approvalHistory) &&
      Array.isArray(declinedProposals) &&
      ['post_shop', 'checkout'].includes(phase),
    'invalid_tolerance_proposal',
  )
  // Never propose during checkout: approval fatigue is highest exactly
  // when the owner just wants to finish.
  if (phase === 'checkout')
    return {
      proposals: [],
      deferred: [...TOLERANCE_KINDS],
      deferredReason: 'post_shop_only',
      tolerances: tol,
      may_pay: false,
    }
  const never = new Set(tol.neverTolerateIds)
  const candidates = []
  for (const kind of TOLERANCE_KINDS) {
    const threshold = thresholds[kind] ?? TOLERANCE_PROPOSAL_THRESHOLDS[kind]
    need(int(threshold, 2, 10), 'invalid_tolerance_proposal')
    const evidence = separatedEvidence(approvalHistory, kind, never)
    if (evidence.length < threshold) continue
    const maxObservedCents = Math.max(...evidence.map((h) => Math.abs(h.lineDeltaCents)))
    const kindLimitCents =
      kind === 'price_change'
        ? tol.maxPriceChangeLineDeltaCents
        : tol.maxSubstituteLineDeltaCents
    if (
      kindLimitCents >= maxObservedCents &&
      tol.maxTotalDeltaCents >= maxObservedCents &&
      tol.maxCumulativeDriftCents >= maxObservedCents &&
      (kind === 'price_change' || tol.allowSamePackSubstitute)
    )
      continue
    // Decline suppression: do not nag. Re-propose only when the pattern
    // materially changes — at least two more separated shops of evidence,
    // or a larger observed drift than the owner declined.
    const declined = declinedProposals.find((d) => d?.kind === kind)
    if (
      declined &&
      evidence.length < (declined.evidenceCount ?? 0) + 2 &&
      maxObservedCents <= (declined.maxObservedCents ?? 0)
    )
      continue
    const proposedTolerances = ownerTolerances({
      ...tol,
      maxPriceChangeLineDeltaCents:
        kind === 'price_change'
          ? Math.max(tol.maxPriceChangeLineDeltaCents, maxObservedCents)
          : tol.maxPriceChangeLineDeltaCents,
      maxSubstituteLineDeltaCents:
        kind === 'same_pack_substitute'
          ? Math.max(tol.maxSubstituteLineDeltaCents, maxObservedCents)
          : tol.maxSubstituteLineDeltaCents,
      maxTotalDeltaCents: Math.max(tol.maxTotalDeltaCents, maxObservedCents),
      maxCumulativeDriftCents: Math.max(tol.maxCumulativeDriftCents, maxObservedCents),
      allowSamePackSubstitute: tol.allowSamePackSubstitute || kind === 'same_pack_substitute',
    })
    const what =
      kind === 'same_pack_substitute'
        ? `same-pack substitutions up to ${formatCents(maxObservedCents)} per line`
        : `line price changes up to ${formatCents(maxObservedCents)} per line`
    candidates.push({
      kind,
      evidenceCount: evidence.length,
      threshold,
      separatedShops: evidence.length,
      maxObservedCents,
      proposedTolerances,
      timing: 'post_shop',
      prompt: `You've accepted this ${kind === 'same_pack_substitute' ? 'swap' : 'price change'} on ${evidence.length} separate shops. Allow ${what} without asking, shown on the slip each time and counted against your proposed ${formatCents(proposedTolerances.maxCumulativeDriftCents)} cumulative drift budget and ${formatCents(proposedTolerances.maxTotalDeltaCents)} total-delta budget?`,
      acceptAction: 'owner_tap',
      revokeAction: 'owner_tap',
      declineAction: 'owner_tap',
      silentlyLearned: false,
      reasonCode: 'BSK-APR-TOLERANCE-PROPOSED',
      may_pay: false,
    })
  }
  // One proposal at a time: strongest evidence ratio first, rest deferred.
  candidates.sort((a, b) => b.evidenceCount / b.threshold - a.evidenceCount / a.threshold)
  return {
    proposals: candidates.slice(0, 1),
    deferred: candidates.slice(1).map((c) => c.kind),
    tolerances: tol,
    may_pay: false,
  }
}

// Declining is recorded by the host so Basket does not nag; the record
// carries the evidence fingerprint suppression compares against.
export function declineToleranceProposal({
  proposal,
  ownerConfirmed = false,
  now = Date.now(),
} = {}) {
  need(ownerConfirmed === true, 'owner_only')
  need(
    proposal && TOLERANCE_KINDS.includes(proposal.kind) && Number.isSafeInteger(now),
    'invalid_tolerance_proposal',
  )
  return {
    declined: {
      kind: proposal.kind,
      declinedAt: now,
      evidenceCount: proposal.evidenceCount ?? 0,
      maxObservedCents: proposal.maxObservedCents ?? 0,
    },
    reasonCode: 'BSK-APR-TOLERANCE-DECLINED',
    may_pay: false,
  }
}

// Accepting is an owner decision, recorded as a standing tolerance the host
// holds, with a context snapshot so later context change can resurface it.
// Basket persists nothing itself.
export function acceptToleranceProposal({
  proposal,
  ownerConfirmed = false,
  now = Date.now(),
  context = null,
} = {}) {
  need(ownerConfirmed === true, 'owner_only')
  need(
    proposal && TOLERANCE_KINDS.includes(proposal.kind) && Number.isSafeInteger(now),
    'invalid_tolerance_proposal',
  )
  const tolerances = ownerTolerances(proposal.proposedTolerances)
  return {
    tolerances,
    standing: {
      kind: proposal.kind,
      acceptedAt: now,
      lastReviewedAt: now,
      uses: 0,
      lastUsedAt: null,
      driftSinceReviewCents: 0,
      nearLimitCount: 0,
      driftBudgetCents: tolerances.maxCumulativeDriftCents,
      context,
    },
    reasonCode: 'BSK-APR-TOLERANCE-PROPOSED',
    may_pay: false,
  }
}

// Revoke is as easy as accept: one owner tap returns that kind to exact.
export function revokeTolerance({ tolerances = ownerTolerances(), kind } = {}) {
  const tol = ownerTolerances(tolerances)
  need(TOLERANCE_KINDS.includes(kind), 'invalid_tolerance_proposal')
  return {
    tolerances: ownerTolerances({
      ...tol,
      allowSamePackSubstitute:
        kind === 'same_pack_substitute' ? false : tol.allowSamePackSubstitute,
      maxPriceChangeLineDeltaCents:
        kind === 'price_change' ? 0 : tol.maxPriceChangeLineDeltaCents,
      maxSubstituteLineDeltaCents:
        kind === 'same_pack_substitute' ? 0 : tol.maxSubstituteLineDeltaCents,
    }),
    revoked: kind,
    reasonCode: 'BSK-APR-TOLERANCE-REVOKED',
    may_pay: false,
  }
}

// Standing tolerances resurface drift-led, with time as backstop — not the
// other way round. recordToleranceUse accumulates the gross drift the
// tolerance actually consumed since last review and how often it nearly
// hit the per-basket limit; standingToleranceReview keys off that.
export function recordToleranceUse({
  standing = [],
  kind,
  now = Date.now(),
  driftCents = 0,
  budgetCents = null,
} = {}) {
  need(
    Array.isArray(standing) &&
      TOLERANCE_KINDS.includes(kind) &&
      Number.isSafeInteger(now) &&
      int(Math.abs(driftCents)),
    'invalid_tolerance_proposal',
  )
  return standing.map((s) => {
    if (s?.kind !== kind) return s
    const budget = budgetCents ?? s.driftBudgetCents ?? null
    const nearLimit = budget > 0 && Math.abs(driftCents) >= 0.8 * budget
    return {
      ...s,
      uses: (int(s.uses) ? s.uses : 0) + 1,
      lastUsedAt: now,
      driftSinceReviewCents:
        (int(s.driftSinceReviewCents) ? s.driftSinceReviewCents : 0) + Math.abs(driftCents),
      nearLimitCount: (int(s.nearLimitCount) ? s.nearLimitCount : 0) + (nearLimit ? 1 : 0),
      ...(budget ? { driftBudgetCents: budget } : {}),
    }
  })
}

const CONTEXT_KEYS = ['store', 'householdMembers', 'dietaryConstraints']
function contextChanged(standingContext, currentContext) {
  if (!standingContext || !currentContext) return []
  return CONTEXT_KEYS.filter(
    (k) =>
      currentContext[k] !== undefined &&
      JSON.stringify(currentContext[k]) !== JSON.stringify(standingContext[k]),
  )
}

// Due when: cumulative drift since review consumed a meaningful chunk of
// budget (default half), or the tolerance nearly hit its limit twice, or
// context changed (new store / household member / dietary constraint), or
// a long gap since it last fired, or the 28-day ceiling arrives. Pennies
// of drift at the ceiling fold into a monthly digest instead of a prompt,
// with a hard ceiling (default 56 days) so nothing hides forever. Legacy
// records without drift data keep the old uses/time triggers. Slip
// attention is deliberately not a signal: opening is not reading.
export function standingToleranceReview({
  standing = [],
  now = Date.now(),
  reviewAfterUses = 8,
  reviewAfterMs = 28 * 24 * 60 * 60 * 1000,
  hardCeilingMs = 56 * 24 * 60 * 60 * 1000,
  longGapMs = 56 * 24 * 60 * 60 * 1000,
  meaningfulDriftFraction = 0.5,
  penniesCents = 10,
  currentContext = null,
} = {}) {
  need(
    Array.isArray(standing) &&
      Number.isSafeInteger(now) &&
      int(reviewAfterUses, 1, 1000) &&
      int(reviewAfterMs, 1, 1e12),
    'invalid_tolerance_proposal',
  )
  const due = [],
    digest = []
  for (const s of standing) {
    if (!s || !TOLERANCE_KINDS.includes(s.kind)) continue
    const uses = int(s.uses) ? s.uses : 0
    const drift = int(s.driftSinceReviewCents) ? s.driftSinceReviewCents : null
    const budget = int(s.driftBudgetCents) && s.driftBudgetCents > 0 ? s.driftBudgetCents : null
    const ageMs = Number.isSafeInteger(s.lastReviewedAt) ? now - s.lastReviewedAt : 0
    const changed = contextChanged(s.context, currentContext)
    const longGap = Number.isSafeInteger(s.lastUsedAt) && now - s.lastUsedAt >= longGapMs
    const reasons = []
    if (changed.length) reasons.push(`context_change:${changed.join(',')}`)
    if (longGap) reasons.push('long_gap')
    if (drift !== null && budget && drift >= meaningfulDriftFraction * budget)
      reasons.push('meaningful_drift')
    if ((s.nearLimitCount ?? 0) >= 2) reasons.push('near_limit_repeated')
    if (drift === null && uses >= reviewAfterUses) reasons.push('repeated_use')
    if (ageMs >= hardCeilingMs) reasons.push('hard_ceiling')
    else if (ageMs >= reviewAfterMs) {
      if (drift !== null && drift <= penniesCents && !changed.length)
        digest.push({
          kind: s.kind,
          uses,
          driftSinceReviewCents: drift,
          reason: 'pennies_digest',
          may_pay: false,
        })
      else reasons.push('review_ceiling')
    }
    if (!reasons.length) continue
    due.push({
      kind: s.kind,
      uses,
      driftSinceReviewCents: drift,
      reasons,
      prompt: `Still allow ${s.kind === 'same_pack_substitute' ? 'same-pack substitutions' : 'line price changes'} without asking? Used ${uses} times${drift !== null ? `, ${formatCents(drift)} of drift` : ''} since you last reviewed it. Keep or revoke — either is one tap.`,
      actions: ['keep', 'revoke'],
      reasonCode: 'BSK-APR-TOLERANCE-REVIEW',
      may_pay: false,
    })
  }
  return { due, digest, may_pay: false }
}

// Provenance slip: proof is only as good as host inputs. Each line states
// where its price came from, when checked, exact match vs accepted swap.
// Missing/stale provenance is flagged, never presented as confident proof.
