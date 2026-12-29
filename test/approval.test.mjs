import test from 'node:test'
import assert from 'node:assert/strict'
import {
  ownerTolerances,
  assessApprovalChange,
  provenanceSlip,
  decayStockCandidates,
  adversarialDemo,
  proposeTolerances,
  acceptToleranceProposal,
  declineToleranceProposal,
  revokeTolerance,
  recordToleranceUse,
  standingToleranceReview,
} from '../skills/family-shopping/scripts/approval.mjs'
import { demo } from '../skills/family-shopping/scripts/demo.mjs'
import { planShop } from '../skills/family-shopping/scripts/core.mjs'

const NOW = 1700000000000
const cart = () => planShop(demo(NOW), NOW).recommendation

test('default exact: one cent reapproves', () => {
  const c = cart(),
    changed = structuredClone(c)
  changed.lines[0].unit += 1
  changed.total += 1
  const v = assessApprovalChange({ approvedCart: c, changedCart: changed })
  assert.equal(v.outcome, 'reapprove')
  assert.equal(v.may_pay, false)
  assert.equal(assessApprovalChange({ approvedCart: c, changedCart: c }).outcome, 'exact')
})

test('approval binds context: identity/method change reapproves; slot without owner window reapproves', () => {
  const c = cart()
  const tol = ownerTolerances({
    maxTotalDeltaCents: 100000,
    maxLineDeltaCents: 100000,
    allowSamePackSubstitute: true,
  })
  for (const [field, value] of [
    ['store', 'Other Store'],
    ['currency', 'GBP'],
    ['destination', 'zone-9'],
    ['revision', 99],
    ['method', 'collection'],
    ['slot', 'Sat 10-12'],
    ['household', 'other-household'],
  ]) {
    const changed = { ...structuredClone(c), [field]: value }
    const v = assessApprovalChange({ approvedCart: c, changedCart: changed, tolerances: tol })
    assert.equal(v.outcome, 'reapprove', field)
    assert.ok(
      v.breaches.some((b) => b.kind === 'context_change' && b.field === field),
      field,
    )
    assert.match(v.slipLines[0], /context changed|Delivery slot changed/)
  }
  // A requote of the same cart (fresh quoteId/expires) stays exact.
  const requoted = { ...structuredClone(c), quoteId: 'fresh-quote', expires: c.expires + 900000 }
  assert.equal(assessApprovalChange({ approvedCart: c, changedCart: requoted }).outcome, 'exact')
})

test('owner tolerance: same-pack substitute within caps, visible on slip', () => {
  const c = cart(),
    changed = structuredClone(c)
  changed.lines[0].sku = 'swap'
  changed.lines[0].unit += 10
  changed.total += 10 * changed.lines[0].qty
  const tol = ownerTolerances({
    maxTotalDeltaCents: 200,
    maxLineDeltaCents: 50,
    allowSamePackSubstitute: true,
  })
  const v = assessApprovalChange({ approvedCart: c, changedCart: changed, tolerances: tol })
  assert.equal(v.outcome, 'within_owner_tolerance')
  assert.match(v.slipLines[0], /substitute/)
})

test('never-tolerate (allergen) line and added item always reapprove', () => {
  const c = cart(),
    changed = structuredClone(c)
  changed.lines[0].unit += 1
  changed.total += changed.lines[0].qty
  const tol = ownerTolerances({
    maxTotalDeltaCents: 200,
    maxLineDeltaCents: 50,
    neverTolerateIds: [changed.lines[0].id],
  })
  assert.equal(
    assessApprovalChange({ approvedCart: c, changedCart: changed, tolerances: tol }).outcome,
    'reapprove',
  )
  const added = structuredClone(c)
  added.lines.push({ id: 'extra', sku: 'extra', pack: '1', qty: 1, unit: 1 })
  added.total += 1
  assert.equal(
    assessApprovalChange({ approvedCart: c, changedCart: added, tolerances: tol }).outcome,
    'reapprove',
  )
})

test('provenance slip flags missing/stale, confident only when fresh', () => {
  const c = cart()
  const fresh = c.lines.map((l) => ({
    id: l.id,
    source: 'host-quote',
    checkedAt: NOW,
    match: l.sku === l.id ? 'exact' : 'accepted_swap',
  }))
  assert.equal(provenanceSlip({ cart: c, provenance: fresh, now: NOW }).confident, true)
  const gap = provenanceSlip({ cart: c, provenance: fresh.slice(1), now: NOW })
  assert.equal(gap.confident, false)
  assert.equal(gap.flagged.length, 1)
  assert.match(gap.text, /Not confident proof/)
})

test('stale HAVE decays high to ask, never suggests skip', () => {
  const base = {
    candidateId: 'c1',
    itemId: 'whole-milk',
    rawLabel: 'milk',
    pack: '2L',
    qtyEstimate: 2,
    qtyBasis: 'counted',
    location: 'fridge',
    confidence: 'high',
    source: 'photo',
    evidenceRef: 'e1',
  }
  const fresh = decayStockCandidates([{ ...base, observedAt: NOW }], NOW)
  assert.equal(fresh.candidates[0].effectiveConfidence, 'high')
  const half = decayStockCandidates([{ ...base, observedAt: NOW - 3 * 3600e3 }], NOW)
  assert.equal(half.candidates[0].effectiveConfidence, 'medium')
  const stale = decayStockCandidates([{ ...base, observedAt: NOW - 5 * 3600e3 }], NOW)
  assert.equal(stale.candidates[0].stale, true)
  assert.equal(stale.candidates[0].action, 'ask')
  assert.equal(stale.candidates[0].canSuggestSkip, false)
})

test('adversarial demo: no login, duplicate caught, both attacks refused', () => {
  const d = adversarialDemo(NOW)
  assert.equal(d.loginRequired, false)
  assert.equal(d.fictional, true)
  assert.equal(d.duplicate.flagged, true)
  assert.equal(d.duplicate.quantitiesSummed, false)
  assert.deepEqual(
    d.refusals.map((r) => r.outcome),
    ['reapprove', 'reapprove'],
  )
  assert.equal(d.may_pay, false)
})

test('in-context proposal: separated, stakes-weighted, post-shop only', () => {
  const swap = (shopId) => ({
    kind: 'same_pack_substitute',
    id: 'milk',
    lineDeltaCents: 40,
    ownerApproved: true,
    shopId,
  })
  const price = (shopId) => ({
    kind: 'price_change',
    id: 'eggs',
    lineDeltaCents: 15,
    ownerApproved: true,
    shopId,
  })
  // Same shop twice is one piece of evidence, not a pattern.
  assert.equal(proposeTolerances({ approvalHistory: [price('a'), price('a')] }).proposals.length, 0)
  // Price drift: 2 separated shops propose. Swap: needs 3.
  assert.equal(proposeTolerances({ approvalHistory: [swap('a'), swap('b')] }).proposals.length, 0)
  const { proposals } = proposeTolerances({ approvalHistory: [swap('a'), swap('b'), swap('c')] })
  assert.equal(proposals.length, 1)
  assert.equal(proposals[0].silentlyLearned, false)
  assert.equal(proposals[0].separatedShops, 3)
  assert.match(proposals[0].prompt, /accepted this swap on 3 separate shops/)
  assert.equal(proposals[0].proposedTolerances.allowSamePackSubstitute, true)
  assert.equal(proposals[0].proposedTolerances.maxSubstituteLineDeltaCents, 40)
  assert.equal(proposals[0].proposedTolerances.maxPriceChangeLineDeltaCents, 0)
  // A rejection resets the streak.
  assert.equal(
    proposeTolerances({
      approvalHistory: [
        price('a'),
        { ...price('b'), ownerApproved: false, ownerDecision: 'rejected' },
        price('c'),
      ],
    }).proposals.length,
    0,
  )
  // Never during checkout; one proposal at a time, rest deferred.
  assert.equal(
    proposeTolerances({ approvalHistory: [price('a'), price('b')], phase: 'checkout' }).proposals
      .length,
    0,
  )
  const both = proposeTolerances({
    approvalHistory: [price('a'), price('b'), swap('a'), swap('b'), swap('c')],
  })
  assert.equal(both.proposals.length, 1)
  assert.equal(both.deferred.length, 1)
  // Not owner-approved history and never-tolerate lines never propose.
  assert.equal(
    proposeTolerances({
      approvalHistory: [
        { ...price('a'), ownerApproved: false },
        { ...price('b'), ownerApproved: false },
      ],
    }).proposals.length,
    0,
  )
  assert.equal(
    proposeTolerances({
      approvalHistory: [price('a'), price('b')],
      tolerances: ownerTolerances({ neverTolerateIds: ['eggs'] }),
    }).proposals.length,
    0,
  )
  // Decline suppresses until pattern materially changes.
  const priceProposal = proposeTolerances({ approvalHistory: [price('a'), price('b')] })
    .proposals[0]
  const { declined } = declineToleranceProposal({
    proposal: priceProposal,
    ownerConfirmed: true,
    now: NOW,
  })
  assert.equal(
    proposeTolerances({
      approvalHistory: [price('a'), price('b'), price('c')],
      declinedProposals: [declined],
    }).proposals.length,
    0,
  )
  assert.equal(
    proposeTolerances({
      approvalHistory: [price('a'), price('b'), price('c'), price('d')],
      declinedProposals: [declined],
    }).proposals.length,
    1,
  )
  // Accept needs the owner; revoke returns the kind to exact.
  assert.throws(() => acceptToleranceProposal({ proposal: proposals[0] }), /owner_only/)
  const accepted = acceptToleranceProposal({
    proposal: proposals[0],
    ownerConfirmed: true,
    now: NOW,
    context: { store: 'tesco' },
  })
  assert.equal(accepted.standing.uses, 0)
  assert.equal(accepted.standing.context.store, 'tesco')
  const revoked = revokeTolerance({ tolerances: accepted.tolerances, kind: 'same_pack_substitute' })
  assert.equal(revoked.tolerances.allowSamePackSubstitute, false)
})

test('drift-led resurfacing: drift clock, pennies digest, context change', () => {
  const base = {
    kind: 'price_change',
    acceptedAt: NOW,
    lastReviewedAt: NOW,
    uses: 0,
    lastUsedAt: null,
    driftSinceReviewCents: 0,
    nearLimitCount: 0,
    driftBudgetCents: 200,
    context: { store: 'tesco', householdMembers: 4, dietaryConstraints: [] },
  }
  // Meaningful drift (>= half budget) resurfaces early, before 28 days.
  let standing = recordToleranceUse({
    standing: [base],
    kind: 'price_change',
    now: NOW,
    driftCents: 120,
  })
  let review = standingToleranceReview({ standing, now: NOW })
  assert.equal(review.due.length, 1)
  assert.ok(review.due[0].reasons.includes('meaningful_drift'))
  // Near-limit twice resurfaces even under half budget in total.
  standing = recordToleranceUse({
    standing: [{ ...base, driftBudgetCents: 1000 }],
    kind: 'price_change',
    now: NOW,
    driftCents: 850,
  })
  standing = recordToleranceUse({ standing, kind: 'price_change', now: NOW, driftCents: 850 })
  // (drift also meaningful here; near-limit counted)
  assert.equal(standing[0].nearLimitCount, 2)
  // Pennies at 28 days fold into digest, not a prompt; hard ceiling prompts.
  const pennies = [{ ...base, uses: 4, driftSinceReviewCents: 6, lastUsedAt: NOW }]
  review = standingToleranceReview({ standing: pennies, now: NOW + 29 * 24 * 3600e3 })
  assert.equal(review.due.length, 0)
  assert.equal(review.digest.length, 1)
  assert.equal(
    standingToleranceReview({ standing: pennies, now: NOW + 57 * 24 * 3600e3 }).due.length,
    1,
  )
  // Context change resurfaces immediately.
  review = standingToleranceReview({
    standing: [base],
    now: NOW,
    currentContext: { store: 'aldi' },
  })
  assert.equal(review.due.length, 1)
  assert.match(review.due[0].reasons[0], /context_change:store/)
  // Long gap since last fired resurfaces.
  review = standingToleranceReview({
    standing: [
      {
        ...base,
        lastReviewedAt: NOW - 57 * 24 * 3600e3,
        lastUsedAt: NOW - 57 * 24 * 3600e3,
        driftSinceReviewCents: 50,
      },
    ],
    now: NOW,
  })
  assert.ok(review.due[0].reasons.includes('long_gap'))
})

test('cumulative drift: small tolerated changes cannot net off past budget', () => {
  const lines = Array.from({ length: 10 }, (_, i) => ({
    id: `item-${i}`,
    sku: `item-${i}`,
    pack: '1',
    qty: 1,
    unit: 100,
  }))
  const approved = { lines, total: 1000 }
  const changed = structuredClone(approved)
  changed.lines.forEach((l, i) => {
    l.unit += i % 2 ? -40 : 40
  })
  // Net total unchanged, each line within 50c, but drift is 400c.
  const tol = ownerTolerances({
    maxTotalDeltaCents: 200,
    maxLineDeltaCents: 50,
    maxCumulativeDriftCents: 200,
  })
  const v = assessApprovalChange({ approvedCart: approved, changedCart: changed, tolerances: tol })
  assert.equal(v.totalDeltaCents, 0)
  assert.equal(v.toleratedDriftCents, 400)
  assert.equal(v.outcome, 'reapprove')
  assert.equal(v.reasonCode, 'BSK-APR-DRIFT-OVER-BUDGET')
  assert.match(v.slipLines.at(-1), /Total tolerated drift: €4\.00 of €2\.00/)
  const within = assessApprovalChange({
    approvedCart: approved,
    changedCart: changed,
    tolerances: ownerTolerances({
      maxTotalDeltaCents: 200,
      maxLineDeltaCents: 50,
      maxCumulativeDriftCents: 400,
    }),
  })
  assert.equal(within.outcome, 'within_owner_tolerance')
  assert.match(within.slipLines[0], /line price tolerance/)
})

test('standing tolerances resurface: legacy records keep uses/time triggers', () => {
  // Legacy standing record (no drift fields): 8 uses resurfaces.
  const legacy = {
    kind: 'same_pack_substitute',
    acceptedAt: NOW,
    lastReviewedAt: NOW,
    uses: 8,
    lastUsedAt: NOW,
  }
  const due = standingToleranceReview({ standing: [legacy], now: NOW })
  assert.equal(due.due.length, 1)
  assert.deepEqual(due.due[0].actions, ['keep', 'revoke'])
  assert.equal(
    standingToleranceReview({ standing: [{ ...legacy, uses: 1 }], now: NOW + 29 * 24 * 3600e3 }).due
      .length,
    1,
  )
  assert.equal(
    standingToleranceReview({ standing: [{ ...legacy, uses: 1 }], now: NOW }).due.length,
    0,
  )
  // Drift-tracked record: uses alone with zero drift do not prompt.
  let standing = [
    {
      kind: 'same_pack_substitute',
      acceptedAt: NOW,
      lastReviewedAt: NOW,
      uses: 0,
      lastUsedAt: null,
      driftSinceReviewCents: 0,
      nearLimitCount: 0,
      driftBudgetCents: 200,
    },
  ]
  for (let i = 0; i < 8; i++)
    standing = recordToleranceUse({
      standing,
      kind: 'same_pack_substitute',
      now: NOW + i,
      driftCents: 0,
    })
  assert.equal(standing[0].uses, 8)
  assert.equal(standingToleranceReview({ standing, now: NOW }).due.length, 0)
})

test('slot-window tolerance: window not delta, fee + freshness bounded, identity/method outside', () => {
  const lines = [
    { id: 'milk', sku: 'milk', pack: '2L', qty: 1, unit: 200 },
    { id: 'eggs', sku: 'eggs', pack: '12', qty: 1, unit: 300 },
  ]
  const base = {
    store: 'Oak',
    currency: 'EUR',
    destination: 'zone-1',
    household: 'h1',
    revision: 1,
    method: 'delivery',
    dietaryConstraints: ['gluten-free'],
    slot: { date: '2026-12-28', start: '10:00', end: '12:00' },
    fees: 350,
    discount: 0,
    lines,
    total: 850,
    freshnessDates: { milk: '2027-01-02', eggs: '2027-01-05' },
  }
  const tol = ownerTolerances({
    maxTotalDeltaCents: 200,
    maxCumulativeDriftCents: 200,
    slotWindow: { date: '2026-12-28', earliest: '09:00', latest: '17:00' },
  })
  // Inside window, fee +50 within budget, freshness unchanged: tolerated, named.
  const inside = {
    ...structuredClone(base),
    slot: { date: '2026-12-28', start: '14:00', end: '16:00' },
    fees: 400,
    total: 900,
  }
  const v = assessApprovalChange({ approvedCart: base, changedCart: inside, tolerances: tol })
  assert.equal(v.outcome, 'within_owner_tolerance')
  assert.equal(v.toleratedSlotChange.feeDeltaCents, 50)
  assert.match(v.slipLines[0], /slot-window tolerance/)
  assert.match(v.slipLines[0], /freshness dates unchanged/)
  assert.equal(v.may_pay, false)
  // Same slot, no fee movement: still a tolerated change, never "exact".
  assert.equal(
    assessApprovalChange({
      approvedCart: base,
      changedCart: { ...structuredClone(inside), fees: 350, total: 850 },
      tolerances: tol,
    }).outcome,
    'within_owner_tolerance',
  )
  const reapprove = (changed, t = tol) =>
    assessApprovalChange({ approvedCart: base, changedCart: changed, tolerances: t })
  // Outside window (crosses evening), date change, fee over budget,
  // freshness changed or unknown, no window declared, free-text slot.
  for (const [name, changed, reason] of [
    [
      'outside',
      { ...structuredClone(base), slot: { date: '2026-12-28', start: '18:00', end: '20:00' } },
      'slot_outside_window',
    ],
    [
      'date',
      { ...structuredClone(base), slot: { date: '2026-12-29', start: '10:00', end: '12:00' } },
      'slot_date_change',
    ],
    ['fee', { ...structuredClone(inside), fees: 600, total: 1100 }, 'fee_over_drift_budget'],
    [
      'freshness',
      { ...structuredClone(inside), freshnessDates: { milk: '2027-01-01', eggs: '2027-01-05' } },
      'freshness_dates_changed',
    ],
    [
      'freshness-unknown',
      (() => {
        const c = structuredClone(inside)
        delete c.freshnessDates
        return c
      })(),
      'freshness_unknown',
    ],
    ['free-text', { ...structuredClone(base), slot: 'Mon 14-16' }, 'slot_not_structured'],
  ]) {
    const r = reapprove(changed)
    assert.equal(r.outcome, 'reapprove', name)
    assert.ok(
      r.breaches.some((b) => b.field === 'slot' && b.reasons.includes(reason)),
      name,
    )
    assert.match(r.slipLines[0], /Delivery slot changed/, name)
  }
  assert.equal(
    reapprove(inside, ownerTolerances({ maxTotalDeltaCents: 200, maxCumulativeDriftCents: 200 }))
      .outcome,
    'reapprove',
  )
  // Identity context and method stay outside even with a slot window.
  for (const [field, value] of [
    ['store', 'Other'],
    ['method', 'collection'],
    ['dietaryConstraints', []],
    ['household', 'h2'],
  ]) {
    const r = reapprove({ ...structuredClone(inside), [field]: value })
    assert.equal(r.outcome, 'reapprove', field)
    assert.ok(
      r.breaches.some((b) => b.kind === 'context_change' && b.field === field),
      field,
    )
  }
  // Invalid windows are rejected, never silently widened.
  assert.throws(
    () =>
      ownerTolerances({ slotWindow: { date: '2026-12-28', earliest: '17:00', latest: '09:00' } }),
    /invalid_tolerances/,
  )
  assert.throws(
    () =>
      ownerTolerances({ slotWindow: { date: '28-12-2026', earliest: '09:00', latest: '17:00' } }),
    /invalid_tolerances/,
  )
})
