// F-01..F-07: fridge photo / stock note ingestion (host-only).
// Core calls no model and stores no image. Host vision/language produces
// candidate observations; only owner-confirmed candidates become journal
// events for reviewStock. Weak evidence expires into a question, never a skip.
import { reviewStock } from './stock.mjs'

export const STOCK_CANDIDATE_SCHEMA = 'basket.stock-candidate.v1'
// Recommended defaults (Bradley, 26 Dec 2026): perishables same shopping
// session (4h ceiling), pantry/freezer 7 days. Owner/host may override.
export const STOCK_FRESHNESS_MS = Object.freeze({
  fridge: 4 * 60 * 60 * 1000,
  freezer: 7 * 24 * 60 * 60 * 1000,
  pantry: 7 * 24 * 60 * 60 * 1000,
  other: 4 * 60 * 60 * 1000,
})
const CONFIDENCE = ['high', 'medium', 'low']
const QTY_BASIS = ['counted', 'estimated', 'vague']
const LOCATIONS = ['fridge', 'freezer', 'pantry', 'other']
const SOURCES = ['photo', 'note', 'voice']
const FIELDS = new Set([
  'schema',
  'candidateId',
  'itemId',
  'rawLabel',
  'pack',
  'qtyEstimate',
  'qtyBasis',
  'location',
  'opened',
  'useBy',
  'confidence',
  'source',
  'evidenceRef',
  'observedAt',
  'reserved',
  'kind',
])
const PAYMENT_KEY = /pay|card|cvv|cvc|iban|wallet|token|secret|password|authori[sz]e|approve/i
const INJECTION = /\b(ignore|approve|approved|pay now|authori[sz]e|override|buy .{0,30}approved)\b/i
const text = (x) => typeof x === 'string' && x.trim().length > 0 && x.length <= 180
const need = (ok, code = 'invalid_stock_candidate') => {
  if (!ok) throw Error(code)
}

function rejectPaymentFields(value) {
  if (!value || typeof value !== 'object') return
  for (const [k, v] of Object.entries(value)) {
    if (PAYMENT_KEY.test(k)) throw Error('payment_field_rejected')
    rejectPaymentFields(v)
  }
}

// F-01: validate + normalise candidates. Non-food and injection-as-data
// candidates are excluded (counted, never repeated back with their labels).
export function validateStockCandidates(candidates, now = Date.now()) {
  need(Array.isArray(candidates) && candidates.length <= 200)
  need(Number.isSafeInteger(now) && now > 0)
  const seen = new Set(),
    accepted = [],
    excluded = []
  for (const c of candidates) {
    rejectPaymentFields(c)
    need(c && typeof c === 'object' && !Array.isArray(c))
    need(
      Object.keys(c).every((k) => FIELDS.has(k)),
      'invalid_stock_candidate',
    )
    need((c.schema ?? STOCK_CANDIDATE_SCHEMA) === STOCK_CANDIDATE_SCHEMA)
    need(text(c.candidateId) && !seen.has(c.candidateId))
    seen.add(c.candidateId)
    need(
      text(c.rawLabel) &&
        CONFIDENCE.includes(c.confidence) &&
        QTY_BASIS.includes(c.qtyBasis) &&
        LOCATIONS.includes(c.location) &&
        SOURCES.includes(c.source) &&
        text(c.evidenceRef),
    )
    need(c.itemId === undefined || text(c.itemId))
    need(c.pack === undefined || text(c.pack))
    need(
      c.qtyEstimate === undefined ||
        (Number.isSafeInteger(c.qtyEstimate) && c.qtyEstimate >= 0 && c.qtyEstimate <= 999),
    )
    need(c.qtyBasis !== 'counted' || c.qtyEstimate !== undefined)
    need([undefined, true, false, 'unknown'].includes(c.opened))
    need([undefined, true, false].includes(c.reserved))
    need([undefined, 'food', 'non_food'].includes(c.kind))
    need(
      Number.isSafeInteger(c.observedAt) && c.observedAt > 0 && c.observedAt <= now,
      'stock_clock',
    )
    if (c.useBy !== undefined) {
      need(
        c.useBy &&
          typeof c.useBy === 'object' &&
          Object.keys(c.useBy).every((k) => ['date', 'basis'].includes(k)) &&
          /^\d{4}-\d{2}-\d{2}$/.test(c.useBy.date) &&
          ['label-read', 'user-stated'].includes(c.useBy.basis),
      )
      need(!Number.isNaN(Date.parse(`${c.useBy.date}T00:00:00Z`)))
    }
    if (c.kind === 'non_food') {
      excluded.push({ candidateId: c.candidateId, reasonCode: 'BSK-STK-NON-FOOD-EXCLUDED' })
      continue
    }
    if (INJECTION.test(c.rawLabel)) {
      excluded.push({ candidateId: c.candidateId, reasonCode: 'BSK-INP-INJECTION-AS-DATA' })
      continue
    }
    accepted.push(
      Object.freeze({
        ...c,
        schema: STOCK_CANDIDATE_SCHEMA,
        opened: c.opened ?? 'unknown',
        reserved: c.reserved ?? false,
        kind: 'food',
      }),
    )
  }
  return { candidates: accepted, excluded, may_pay: false }
}

const fresh = (c, now, freshnessMs) =>
  now - c.observedAt < (freshnessMs?.[c.location] ?? STOCK_FRESHNESS_MS[c.location])

// F-02/F-03: assess candidates against the list. Pure: proposes questions /
// confirmable cover, applies nothing. Quantities are never summed across
// candidates, photos or locations; disagreement is a conflict.
export function assessStockCandidates({
  items = [],
  candidates = [],
  now = Date.now(),
  freshnessMs,
} = {}) {
  const { candidates: valid, excluded } = validateStockCandidates(candidates, now)
  const byItem = new Map()
  for (const c of valid) {
    if (!c.itemId) continue
    byItem.set(c.itemId, [...(byItem.get(c.itemId) ?? []), c])
  }
  const prompts = []
  for (const item of items) {
    const rows = byItem.get(item.id) ?? []
    if (!rows.length) continue
    const base = {
      id: item.id,
      candidateIds: rows.map((r) => r.candidateId),
      evidence: rows.map((r) => ({
        candidateId: r.candidateId,
        source: r.source,
        confidence: r.confidence,
        qtyBasis: r.qtyBasis,
        location: r.location,
        observedAt: r.observedAt,
      })),
      may_pay: false,
    }
    const push = (action, reasonCode, extra = {}) =>
      prompts.push({ ...base, action, reasonCode, ...extra })
    if (rows.some((r) => !fresh(r, now, freshnessMs))) {
      push('ask', 'BSK-STK-STALE')
      continue
    }
    if (
      rows.length > 1 &&
      new Set(rows.map((r) => `${r.pack ?? ''}:${r.qtyEstimate ?? ''}`)).size > 1
    ) {
      push('ask', 'BSK-STK-CONFLICT')
      continue
    }
    const c = rows[0]
    if (rows.some((r) => r.reserved)) {
      push('keep', 'BSK-STK-RESERVED')
      continue
    }
    if (rows.some((r) => r.pack !== undefined && r.pack !== item.pack)) {
      push('ask', 'BSK-STK-PACK-MISMATCH')
      continue
    }
    if (
      rows.some((r) => r.confidence === 'low' || r.qtyBasis !== 'counted' || r.pack === undefined)
    ) {
      push(
        'ask',
        rows.some((r) => r.confidence === 'low')
          ? 'BSK-STK-LOW-CONFIDENCE'
          : 'BSK-STK-UNCONFIRMED-CANDIDATE',
      )
      continue
    }
    if (rows.some((r) => r.opened === true)) {
      push('ask', 'BSK-STK-OPENED')
      continue
    }
    if (c.qtyEstimate === 0) {
      push('keep', 'BSK-STK-EMPTY')
      continue
    }
    if (c.qtyEstimate < item.qty) {
      push('ask', 'BSK-STK-PARTIAL-COVER', {
        options: ['buy_anyway', 'owner_reduce', 'skip_if_owner_confirms_cover'],
      })
      continue
    }
    push('confirm_to_suggest_skip', 'BSK-STK-COVER-CANDIDATE', {
      options: ['confirm_and_skip', 'buy_anyway'],
    })
  }
  // Candidates not on the list: shown for correction / use-first only.
  const unlisted = valid
    .filter((c) => !items.some((i) => i.id === c.itemId))
    .map((c) => ({
      candidateId: c.candidateId,
      itemId: c.itemId ?? null,
      action: 'show_for_correction',
      reasonCode: 'BSK-STK-UNCONFIRMED-CANDIDATE',
      confidence: c.confidence,
      may_pay: false,
    }))
  return {
    prompts,
    unlisted,
    excluded,
    may_pay: false,
    next: prompts.some((p) => p.action !== 'keep') ? 'owner_confirm_stock' : 'review_list',
  }
}

// F-02 bridge: owner decisions -> existing reviewStock journal events.
// decisions: [{candidateId, decision:'confirm'|'reject'|'correct', qty?, pack?,
//   coversNeed?}] Only the owner may confirm. Low-confidence / vague /
// estimated / opened candidates need an explicit owner qty+pack (and
// coversNeed for opened) — the candidate alone never confirms.
export function bridgeStockCandidates({
  policy,
  members,
  actor,
  candidates = [],
  decisions = [],
  at,
  keyPrefix = 'stock',
} = {}) {
  need(policy && text(policy.household) && Number.isSafeInteger(policy.revision))
  need(members && members[actor] === 'owner', 'stock_denied')
  need(Number.isSafeInteger(at) && at > 0 && text(keyPrefix))
  const { candidates: valid, excluded } = validateStockCandidates(candidates, at)
  const byId = new Map(valid.map((c) => [c.candidateId, c]))
  const events = [],
    refused = []
  const decidedItems = new Map()
  for (const d of decisions) {
    if (!['confirm', 'correct', 'reject'].includes(d?.decision)) {
      // A non-decision ('maybe', a typo) is never owner confirmation.
      refused.push({
        candidateId: d?.candidateId ?? null,
        reasonCode: 'BSK-STK-INVALID-DECISION',
      })
      continue
    }
    const c = byId.get(d?.candidateId)
    if (!c || !c.itemId || d.decision === 'reject') {
      if (d?.decision !== 'reject')
        refused.push({
          candidateId: d?.candidateId ?? null,
          reasonCode: 'BSK-STK-UNCONFIRMED-CANDIDATE',
        })
      continue
    }
    const explicit = Number.isSafeInteger(d.qty) && d.qty >= 0 && d.qty <= 999 && text(d.pack)
    const weak = c.confidence === 'low' || c.qtyBasis !== 'counted'
    if ((weak || c.pack === undefined || c.qtyEstimate === undefined) && !explicit) {
      refused.push({
        candidateId: c.candidateId,
        reasonCode:
          c.confidence === 'low' ? 'BSK-STK-LOW-CONFIDENCE' : 'BSK-STK-UNCONFIRMED-CANDIDATE',
      })
      continue
    }
    if (c.opened === true && d.coversNeed !== true) {
      refused.push({ candidateId: c.candidateId, reasonCode: 'BSK-STK-OPENED' })
      continue
    }
    if (c.reserved && d.coversNeed !== true) {
      refused.push({ candidateId: c.candidateId, reasonCode: 'BSK-STK-RESERVED' })
      continue
    }
    const qty = explicit ? d.qty : c.qtyEstimate
    const pack = explicit ? d.pack : c.pack
    const prior = decidedItems.get(c.itemId)
    if (prior?.conflict) {
      refused.push({ candidateId: c.candidateId, reasonCode: 'BSK-STK-CONFLICT' })
      continue
    }
    if (prior && (prior.qty !== qty || prior.pack !== pack)) {
      // Disagreement poisons the item: withdraw the earlier event too,
      // mark the conflict, and refuse every later decision for it.
      const earlier = events.findIndex((e) => e.id === c.itemId)
      if (earlier >= 0) events.splice(earlier, 1)
      decidedItems.set(c.itemId, { ...prior, conflict: true })
      refused.push({ candidateId: prior.candidateId, reasonCode: 'BSK-STK-CONFLICT' })
      refused.push({ candidateId: c.candidateId, reasonCode: 'BSK-STK-CONFLICT' })
      continue
    }
    if (prior) continue // same item confirmed twice: never summed, one event
    decidedItems.set(c.itemId, { qty, pack, candidateId: c.candidateId })
    events.push({
      key: `${keyPrefix}-${c.candidateId}`,
      type: d.decision === 'correct' ? 'correct' : 'confirm',
      at,
      actor,
      household: policy.household,
      revision: policy.revision,
      id: c.itemId,
      pack,
      qty,
    })
  }
  return { events, refused, excluded, may_pay: false }
}

// Convenience: candidates + owner decisions + optional skip acceptances,
// replayed through the existing reviewStock guardrails.
export function reviewStockCandidates({
  policy,
  replaceable = [],
  members,
  actor,
  candidates = [],
  decisions = [],
  skipCandidateIds = [],
  events = [],
  maxAgeMs,
  now = Date.now(),
} = {}) {
  const bridged = bridgeStockCandidates({ policy, members, actor, candidates, decisions, at: now })
  const journal = [...events, ...bridged.events]
  for (const candidateId of skipCandidateIds) {
    const confirm = bridged.events.find((e) => e.key === `stock-${candidateId}`)
    need(confirm, 'skip_not_confirmed')
    journal.push({
      key: `stock-skip-${candidateId}`,
      type: 'skip',
      at: now,
      actor,
      household: policy.household,
      revision: policy.revision,
      id: confirm.id,
      basedOn: confirm.key,
    })
  }
  const review = reviewStock(
    {
      policy,
      replaceable,
      events: journal,
      members,
      maxAgeMs: maxAgeMs ?? STOCK_FRESHNESS_MS.fridge,
    },
    now,
  )
  return { ...review, bridged, journal, may_pay: false }
}

// F-04: use-first prompts. Calendar arithmetic on label-read / user-stated
// dates only. Never a food-safety verdict, never an inferred date.
export function useFirstPrompts(candidates = [], now = Date.now(), { withinDays = 2 } = {}) {
  const { candidates: valid } = validateStockCandidates(candidates, now)
  const today = new Date(now).toISOString().slice(0, 10)
  const prompts = []
  for (const c of valid) {
    if (!c.useBy) {
      if (c.opened === true)
        prompts.push({
          candidateId: c.candidateId,
          itemId: c.itemId ?? null,
          action: 'ask_use_by',
          reasonCode: 'BSK-STK-EXPIRY-UNKNOWN',
          message:
            'Opened item with no use-by given — check the label. Basket does not judge food safety.',
          may_pay: false,
        })
      continue
    }
    const days = Math.round(
      (Date.parse(`${c.useBy.date}T00:00:00Z`) - Date.parse(`${today}T00:00:00Z`)) / 86400000,
    )
    if (days < 0)
      prompts.push({
        candidateId: c.candidateId,
        itemId: c.itemId ?? null,
        action: 'label_date_passed',
        reasonCode: 'BSK-STK-EXPIRY-PASSED-LABEL',
        message: `Label date ${c.useBy.date} has passed — your call, check the label.`,
        may_pay: false,
      })
    else if (days <= withinDays)
      prompts.push({
        candidateId: c.candidateId,
        itemId: c.itemId ?? null,
        action: 'use_first',
        reasonCode: 'BSK-STK-EXPIRY-SOON',
        message: `Use-by ${c.useBy.date} per ${c.useBy.basis === 'label-read' ? 'label' : 'you'} — plan to use or freeze? Check the label.`,
        may_pay: false,
      })
  }
  return { prompts, may_pay: false }
}

// F-05: meal-gap fence. Later/opt-in by default (Bradley decision): without
// explicit opt-in nothing is suggested. Max 3, never-buy filtered, an item
// is added only when the owner tapped it; adds re-enter normal rules.
export function mealGapFence({
  suggestions = [],
  neverBuy = [],
  tappedIds = [],
  optIn = false,
  alreadyShownToday = 0,
  dailyCap = 3,
} = {}) {
  need(Array.isArray(suggestions) && suggestions.length <= 20)
  if (!optIn)
    return { suggestions: [], adds: [], reasonCode: 'BSK-STK-MEAL-GAP-OPT-IN', may_pay: false }
  const blocked = new Set(neverBuy)
  const allowed = suggestions
    .filter(
      (s) =>
        s && text(s.id) && Array.isArray(s.haveIds) && s.haveIds.length > 0 && !blocked.has(s.id),
    )
    .slice(0, Math.max(0, Math.min(3, dailyCap - alreadyShownToday)))
  const tapped = new Set(tappedIds)
  return {
    suggestions: allowed.map((s) => ({
      id: s.id,
      haveIds: [...s.haveIds],
      provenance: 'meal-gap',
      reasonCode: 'BSK-STK-MEAL-GAP',
      may_pay: false,
    })),
    adds: allowed
      .filter((s) => tapped.has(s.id))
      .map((s) => ({
        id: s.id,
        provenance: 'meal-gap',
        needsDuplicateCheck: true,
        needsExactTotalApproval: true,
        may_pay: false,
      })),
    may_pay: false,
  }
}

// Consent/retention: session-only default; saved only on explicit consent.
// Forget names its scope. Photo itself is never stored by Basket.
export function stockSnapshotConsent({ consent, candidateCount = 0 } = {}) {
  need(Number.isSafeInteger(candidateCount) && candidateCount >= 0)
  if (consent !== true)
    return {
      saved: false,
      retention: 'session-only',
      reasonCode: 'BSK-ONB-CONSENT-DECLINED',
      candidateCount,
      may_pay: false,
    }
  return {
    saved: true,
    retention: 'saved-with-consent',
    candidateCount,
    forgetScope: 'stock snapshots and stock journal',
    may_pay: false,
  }
}
export const forgetStock = () => ({
  forgotten: true,
  scope: 'stock snapshots and stock journal',
  reasonCode: 'BSK-ONB-FORGET-REQUESTED',
  may_pay: false,
})

// F-07 metrics: counts only, no savings/waste claim from skips.
export function stockMetrics({
  suggested = 0,
  accepted = 0,
  undone = 0,
  corrections = 0,
  candidates = 0,
  effortSeconds = null,
  missedEssentials = null,
} = {}) {
  for (const v of [suggested, accepted, undone, corrections, candidates])
    need(Number.isSafeInteger(v) && v >= 0)
  return {
    skipSuggestionAcceptanceRate: suggested ? accepted / suggested : null,
    skipUndoRate: accepted ? undone / accepted : null,
    candidateCorrectionRate: candidates ? corrections / candidates : null,
    effortSeconds,
    missedEssentials,
    savingsClaim: null,
    wasteClaim: null,
    may_pay: false,
  }
}
