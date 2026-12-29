// MEM-03 prototype: one grouped stock review. Pure; approval stays separate.
import { createHash } from 'node:crypto'
import {
  assessStockCandidates,
  decayStockCandidates,
  staplesProfile,
} from '../../skills/family-shopping/scripts/core.mjs'

const need = (ok, code) => {
  if (!ok) throw Error(code)
}
const ageText = (ms) => {
  const h = Math.round(ms / 3600000)
  if (h < 1) return 'under an hour old'
  if (h < 48) return `${h} hour(s) old`
  return `${Math.round(h / 24)} day(s) old`
}
const toCandidate = (o, i) => ({
  candidateId: `obs-${i}-${o.itemId}`,
  itemId: o.itemId,
  rawLabel: o.itemId,
  pack: o.pack,
  qtyEstimate: o.qty,
  qtyBasis: o.qtyBasis,
  location: o.location,
  confidence: o.confidence,
  source: o.source === 'manual' ? 'note' : o.source,
  evidenceRef: 'memory-next',
  observedAt: o.observedAt,
  reserved: o.confirmation === 'unsure' ? false : undefined,
})

export function buildGroupedReview({
  household,
  revision = 0,
  listItems = [],
  observations = [],
  profile = null,
  now = Date.now(),
} = {}) {
  need(typeof household === 'string' && household, 'invalid_household')
  need(Array.isArray(listItems) && Array.isArray(observations), 'invalid_review')
  const neverBuy = new Set(profile?.neverBuy ?? [])
  const relevant = listItems.filter((i) => !neverBuy.has(i.id))
  const excluded = listItems
    .filter((i) => neverBuy.has(i.id))
    .map((i) => ({ id: i.id, action: 'keep', reason: 'excluded_never_buy' }))
  const relObs = observations.filter((o) => relevant.some((i) => i.id === o.itemId))
  const candidates = relObs.map(toCandidate)
  const assessed = assessStockCandidates({ items: relevant, candidates, now })
  const decayed = decayStockCandidates(candidates, now).candidates
  const items = []
  for (const item of relevant) {
    const rows = relObs.filter((o) => o.itemId === item.id)
    if (!rows.length) continue
    const prompt = assessed.prompts.find((p) => p.id === item.id)
    if (!prompt || prompt.action === 'keep') continue
    const dec = decayed.filter((c) => c.itemId === item.id)
    const conflicting =
      prompt.reasonCode === 'BSK-STK-CONFLICT' ||
      new Set(rows.map((r) => `${r.pack}:${r.qty}`)).size > 1
    const stale = dec.some((c) => c.stale) || rows.some((r) => r.expiresAt <= now)
    const group = conflicting ? 'conflicting' : stale ? 'stale' : 'fresh'
    const eligible =
      group === 'fresh' &&
      prompt.action === 'confirm_to_suggest_skip' &&
      rows.length === 1 &&
      rows[0].confirmation === 'confirmed' &&
      rows[0].qty >= item.qty &&
      rows[0].pack === item.pack
    items.push({
      id: item.id,
      pack: item.pack,
      qty: item.qty,
      group,
      eligible,
      reasonCode: prompt.reasonCode,
      evidence: rows.map((r) => ({
        source: r.source,
        observedAt: r.observedAt,
        age: ageText(now - r.observedAt),
        qty: r.qty,
        pack: r.pack,
        confirmation: r.confirmation,
        expiresAt: r.expiresAt,
      })),
      proposedAction: eligible ? 'confirm_to_mark_covered' : 'check_before_buying',
      options: ['confirm', 'correction', 'keep', 'unsure'],
      may_pay: false,
    })
  }
  const evidenceKey = JSON.stringify({
    household,
    revision,
    items: items.map((i) => [
      i.id,
      i.pack,
      i.qty,
      i.group,
      i.eligible,
      i.evidence.map((e) => [e.source, e.observedAt, e.qty, e.pack, e.confirmation, e.expiresAt]),
    ]),
    list: relevant.map((i) => [i.id, i.pack, i.qty]),
  })
  const reviewId = 'rev_' + createHash('sha256').update(evidenceKey).digest('hex').slice(0, 16)
  const groups = { fresh: [], stale: [], conflicting: [] }
  for (const i of items) groups[i.group].push(i.id)
  return {
    reviewId,
    household,
    revision,
    createdAt: now,
    items,
    groups,
    excluded,
    keepAllOption: items.length > 0,
    prompt:
      items.length === 0
        ? null
        : `I have ${items.length} thing(s) to check: ` +
          items
            .map(
              (i) =>
                `${i.id} (${i.group}, ${i.evidence[0].age}, ` + `from ${i.evidence[0].source})`,
            )
            .join('; ') +
          '. Which are still covered? I’ll keep anything you leave unanswered.',
    approval: null,
    needsExactTotalApproval: true,
    may_pay: false,
    consumed: false,
  }
}

// Parse "Rice yes, milk unsure" into per-item answers. A bare "yes" is
// ambiguous and answers nothing.
export function parseGroupedReply(text, review) {
  const answers = {}
  if (typeof text !== 'string') return { answers, ambiguous: true }
  const ids = new Set(review.items.map((i) => i.id.toLowerCase()))
  for (const part of text.split(/[,;]/)) {
    const m = part
      .trim()
      .toLowerCase()
      .match(/^([a-z0-9-]+)\s+(yes|confirm|covered|no|keep|unsure|unknown)$/)
    if (m && ids.has(m[1]))
      answers[m[1]] = ['yes', 'confirm', 'covered'].includes(m[2])
        ? 'confirm'
        : m[2] === 'unsure' || m[2] === 'unknown'
          ? 'unsure'
          : 'keep'
  }
  return { answers, ambiguous: Object.keys(answers).length === 0 }
}

export function applyGroupedReview(review, reply = {}, current = {}) {
  need(review && Array.isArray(review.items), 'invalid_review')
  if (review.consumed) throw Error('replayed_reply')
  const now = current.now ?? Date.now()
  if (current.household !== undefined && current.household !== review.household)
    throw Error('review_invalidated_household')
  if (current.revision !== undefined && current.revision !== review.revision)
    throw Error('review_invalidated_revision')
  if (current.evidenceKey !== undefined && current.evidenceKey !== review.reviewId)
    throw Error('review_invalidated_evidence')
  need(reply.actorRole === undefined || reply.actorRole === 'owner', 'unauthorised_mutation')
  // Conflicting parents: array of answer sets that disagree -> keep.
  let answers = reply.answers ?? {}
  const conflicts = new Set()
  if (Array.isArray(reply.answerSets)) {
    answers = {}
    for (const set of reply.answerSets)
      for (const [id, a] of Object.entries(set)) {
        const v = typeof a === 'string' ? a : a?.action
        if (answers[id] && answers[id] !== v) conflicts.add(id)
        answers[id] = v
      }
  }
  review.consumed = true
  const lines = []
  for (const item of review.items) {
    const raw = reply.keepAll ? 'keep' : answers[item.id]
    const action = typeof raw === 'string' ? raw : raw?.action
    let covered = false,
      reason = 'unanswered_keep'
    if (conflicts.has(item.id)) reason = 'conflicting_parents_keep'
    else if (action === 'keep') reason = 'owner_keep'
    else if (action === 'unsure') reason = 'owner_unsure_keep'
    else if (action === 'correction') {
      // A correction is a new eligible observation, owner-stated now.
      const qty = raw.qty,
        pack = raw.pack
      if (Number.isSafeInteger(qty) && qty >= item.qty && pack === item.pack) {
        covered = true
        reason = 'owner_correction_covers'
      } else reason = 'owner_correction_does_not_cover'
    } else if (action === 'confirm' || action === 'yes') {
      const expiredMidReview = item.evidence.some((e) => e.expiresAt <= now)
      if (item.group === 'conflicting') reason = 'conflicting_evidence_keep'
      else if (!item.eligible && item.group === 'fresh' && item.reasonCode === 'BSK-STK-RESERVED')
        reason = 'reserved_keep'
      else if (expiredMidReview) reason = 'expired_mid_review_keep'
      else {
        covered = true
        reason = 'owner_confirmed_covered_now'
      }
    } else if (action !== undefined) reason = 'ambiguous_answer_keep'
    lines.push({
      id: item.id,
      action: covered ? 'covered' : 'keep',
      reason,
      needsExactTotalApproval: !covered,
      may_pay: false,
    })
  }
  return {
    reviewId: review.reviewId,
    lines,
    excluded: review.excluded ?? [],
    approval: null,
    needsExactTotalApproval: true,
    may_pay: false,
  }
}

// Convenience example used in README/tests.
export function exampleReview(now = Date.now()) {
  const day = 86400000
  const profile = staplesProfile({
    consent: true,
    neverBuy: ['soap'],
    staples: [
      { id: 'rice', pack: '1kg', qty: 1 },
      { id: 'milk', pack: '2L', qty: 1 },
      { id: 'tea', pack: '80', qty: 1 },
    ],
  })
  const obs = (itemId, pack, qty, observedAt, location = 'pantry') => ({
    itemId,
    pack,
    qty,
    qtyBasis: 'counted',
    source: 'note',
    location,
    confidence: 'high',
    observedAt,
    recordedAt: observedAt,
    expiresAt: observedAt + 7 * day,
    confirmation: 'confirmed',
  })
  return buildGroupedReview({
    household: 'synthetic-example',
    revision: 1,
    profile,
    now,
    listItems: profile.staples,
    observations: [
      obs('rice', '1kg', 1, now - day),
      obs('milk', '2L', 1, now - 4 * day, 'fridge'),
      obs('tea', '80', 1, now - day),
      obs('tea', '80', 2, now - day),
    ],
  })
}
