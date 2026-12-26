import test from 'node:test'
import assert from 'node:assert/strict'
import {ownerTolerances, assessApprovalChange, provenanceSlip,
  decayStockCandidates, adversarialDemo} from '../skills/family-shopping/scripts/approval.mjs'
import {demo} from '../skills/family-shopping/scripts/demo.mjs'
import {planShop} from '../skills/family-shopping/scripts/core.mjs'

const NOW = 1700000000000
const cart = () => planShop(demo(NOW), NOW).recommendation

test('default exact: one cent reapproves', () => {
  const c = cart(), changed = structuredClone(c)
  changed.lines[0].unit += 1; changed.total += 1
  const v = assessApprovalChange({approvedCart: c, changedCart: changed})
  assert.equal(v.outcome, 'reapprove'); assert.equal(v.may_pay, false)
  assert.equal(assessApprovalChange({approvedCart: c, changedCart: c}).outcome, 'exact')
})

test('owner tolerance: same-pack substitute within caps, visible on slip', () => {
  const c = cart(), changed = structuredClone(c)
  changed.lines[0].sku = 'swap'; changed.lines[0].unit += 10
  changed.total += 10 * changed.lines[0].qty
  const tol = ownerTolerances({maxTotalDeltaCents: 200, maxLineDeltaCents: 50,
    allowSamePackSubstitute: true})
  const v = assessApprovalChange({approvedCart: c, changedCart: changed, tolerances: tol})
  assert.equal(v.outcome, 'within_owner_tolerance')
  assert.match(v.slipLines[0], /substitute/)
})

test('never-tolerate (allergen) line and added item always reapprove', () => {
  const c = cart(), changed = structuredClone(c)
  changed.lines[0].unit += 1; changed.total += changed.lines[0].qty
  const tol = ownerTolerances({maxTotalDeltaCents: 200, maxLineDeltaCents: 50,
    neverTolerateIds: [changed.lines[0].id]})
  assert.equal(assessApprovalChange({approvedCart: c, changedCart: changed,
    tolerances: tol}).outcome, 'reapprove')
  const added = structuredClone(c)
  added.lines.push({id: 'extra', sku: 'extra', pack: '1', qty: 1, unit: 1})
  added.total += 1
  assert.equal(assessApprovalChange({approvedCart: c, changedCart: added,
    tolerances: tol}).outcome, 'reapprove')
})

test('provenance slip flags missing/stale, confident only when fresh', () => {
  const c = cart()
  const fresh = c.lines.map(l => ({id: l.id, source: 'host-quote',
    checkedAt: NOW, match: l.sku === l.id ? 'exact' : 'accepted_swap'}))
  assert.equal(provenanceSlip({cart: c, provenance: fresh, now: NOW}).confident, true)
  const gap = provenanceSlip({cart: c, provenance: fresh.slice(1), now: NOW})
  assert.equal(gap.confident, false); assert.equal(gap.flagged.length, 1)
  assert.match(gap.text, /Not confident proof/)
})

test('stale HAVE decays high to ask, never suggests skip', () => {
  const base = {candidateId: 'c1', itemId: 'whole-milk', rawLabel: 'milk',
    pack: '2L', qtyEstimate: 2, qtyBasis: 'counted', location: 'fridge',
    confidence: 'high', source: 'photo', evidenceRef: 'e1'}
  const fresh = decayStockCandidates([{...base, observedAt: NOW}], NOW)
  assert.equal(fresh.candidates[0].effectiveConfidence, 'high')
  const half = decayStockCandidates([{...base, observedAt: NOW - 3 * 3600e3}], NOW)
  assert.equal(half.candidates[0].effectiveConfidence, 'medium')
  const stale = decayStockCandidates([{...base, observedAt: NOW - 5 * 3600e3}], NOW)
  assert.equal(stale.candidates[0].stale, true)
  assert.equal(stale.candidates[0].action, 'ask')
  assert.equal(stale.candidates[0].canSuggestSkip, false)
})

test('adversarial demo: no login, duplicate caught, both attacks refused', () => {
  const d = adversarialDemo(NOW)
  assert.equal(d.loginRequired, false); assert.equal(d.fictional, true)
  assert.equal(d.duplicate.flagged, true)
  assert.equal(d.duplicate.quantitiesSummed, false)
  assert.deepEqual(d.refusals.map(r => r.outcome), ['reapprove', 'reapprove'])
  assert.equal(d.may_pay, false)
})
