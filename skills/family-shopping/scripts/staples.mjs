// G-01..G-06: gaps found in the 26 Dec 2026 stock test (host-only).
// Staples profile with consent, vague pack-size defaults (assumptions, never
// cover), photo confidence flow, use-first meal plan, shopping-list
// generation and pilot metrics. Core calls no model, stores nothing, and
// never pays: saving is the host's job and only with explicit consent.
import { validateStockCandidates, useFirstPrompts } from './stock-candidates.mjs'

const text = (x) => typeof x === 'string' && x.trim().length > 0 && x.length <= 180
const count = (x, max = 999) => Number.isSafeInteger(x) && x >= 0 && x <= max
const need = (ok, code = 'invalid_staples') => {
  if (!ok) throw Error(code)
}
const PAYMENT_KEY = /pay|card|cvv|cvc|iban|wallet|token|secret|password|authori[sz]e|approve/i
function rejectPaymentFields(value) {
  if (!value || typeof value !== 'object') return
  for (const [k, v] of Object.entries(value)) {
    if (PAYMENT_KEY.test(k)) throw Error('payment_field_rejected')
    rejectPaymentFields(v)
  }
}

// G-01: always-needed staples profile. Session-only unless the owner
// explicitly consents to save; consent is never inferred from use.
export function staplesProfile({ consent, staples = [], neverBuy = [] } = {}) {
  rejectPaymentFields({ staples, neverBuy })
  need(Array.isArray(staples) && staples.length <= 100)
  need(Array.isArray(neverBuy) && neverBuy.length <= 100 && neverBuy.every(text))
  const seen = new Map()
  for (const s of staples) {
    need(
      s &&
        typeof s === 'object' &&
        text(s.id) &&
        text(s.pack) &&
        count(s.qty) &&
        s.qty > 0 &&
        (s.minQty === undefined || count(s.minQty)),
    )
    need(Object.keys(s).every((k) => ['id', 'pack', 'qty', 'minQty'].includes(k)))
    const prior = seen.get(s.id)
    if (
      prior &&
      (prior.pack !== s.pack || prior.qty !== s.qty || prior.minQty !== (s.minQty ?? s.qty))
    ) {
      throw Error('staple_conflict') // duplicates disagree: never summed/merged
    }
    if (!prior)
      seen.set(
        s.id,
        Object.freeze({ id: s.id, pack: s.pack, qty: s.qty, minQty: s.minQty ?? s.qty }),
      )
  }
  const blocked = new Set(neverBuy)
  const items = [...seen.values()].filter((s) => !blocked.has(s.id))
  if (consent !== true)
    return {
      saved: false,
      retention: 'session-only',
      reasonCode: 'BSK-STK-STAPLES-CONSENT',
      staples: items,
      neverBuy: [...blocked],
      may_pay: false,
    }
  return {
    saved: true,
    retention: 'saved-with-consent',
    reasonCode: 'BSK-STK-STAPLES-SAVED',
    staples: items,
    neverBuy: [...blocked],
    forgetScope: 'staples profile and never-buy list',
    may_pay: false,
  }
}
export const forgetStaples = () => ({
  forgotten: true,
  scope: 'staples profile and never-buy list',
  reasonCode: 'BSK-ONB-FORGET-REQUESTED',
  may_pay: false,
})

// G-02: vague pack-size defaults. "One big bag of Tesco spinach" becomes a
// labelled assumption the owner can confirm in one tap — it is never
// counted evidence and can never cover a list item on its own.
export const PACK_DEFAULTS = Object.freeze({
  spinach: { pack: '200g bag', note: 'typical supermarket bag' },
  'spinach-pasta': { pack: '500g bag', note: 'typical dried pasta bag' },
  pasta: { pack: '500g bag', note: 'typical dried pasta bag' },
  strawberries: { pack: '400g punnet', note: 'typical punnet' },
  bread: { pack: '800g loaf', note: 'typical sliced loaf' },
  milk: { pack: '2L', note: 'typical family bottle' },
  eggs: { pack: '12', note: 'typical dozen box' },
  rice: { pack: '1kg bag', note: 'typical bag' },
  chicken: { pack: '1kg', note: 'typical pack' },
})
export function resolveVaguePack({ itemId, description, retailer } = {}) {
  need(text(itemId))
  const assumed = PACK_DEFAULTS[itemId]
  if (!assumed)
    return {
      itemId,
      assumedPack: null,
      needsConfirm: true,
      canCover: false,
      reasonCode: 'BSK-STK-PACK-UNKNOWN',
      message: `No default pack for ${itemId} — what size is it?`,
      may_pay: false,
    }
  return {
    itemId,
    assumedPack: assumed.pack,
    assumed: true,
    needsConfirm: true,
    canCover: false,
    qtyBasis: 'vague',
    retailer: retailer ?? null,
    description: description ?? null,
    reasonCode: 'BSK-STK-PACK-ASSUMED',
    message: `Assuming ${assumed.pack} (${assumed.note})${retailer ? ` from ${retailer}` : ''} — confirm or correct. Until then it cannot cover a list item.`,
    may_pay: false,
  }
}
// Owner confirmation is the only route from assumption to evidence.
export function confirmAssumedPack({ itemId, assumedPack, ownerConfirmed, qty } = {}) {
  need(text(itemId) && text(assumedPack))
  if (ownerConfirmed !== true)
    return {
      itemId,
      pack: assumedPack,
      confirmed: false,
      canCover: false,
      reasonCode: 'BSK-STK-PACK-ASSUMED',
      may_pay: false,
    }
  need(count(qty) && qty > 0)
  return {
    itemId,
    pack: assumedPack,
    qty,
    confirmed: true,
    canCover: true,
    qtyBasis: 'counted',
    reasonCode: 'BSK-STK-COVER-CANDIDATE',
    may_pay: false,
  }
}

// G-03: photo confidence flow. One compact confirm message grouped by
// consequence: only decision-changing items ask a question. High-confidence
// counted items are shown for correction; medium/estimated ask to confirm;
// low/vague ask what it is. Nothing here confirms or skips by itself.
export function photoConfidenceFlow(candidates = [], now = Date.now(), { listItemIds = [] } = {}) {
  const { candidates: valid, excluded } = validateStockCandidates(candidates, now)
  const onList = new Set(listItemIds)
  const groups = { show: [], confirm: [], ask: [] }
  for (const c of valid) {
    const row = {
      candidateId: c.candidateId,
      itemId: c.itemId ?? null,
      confidence: c.confidence,
      qtyBasis: c.qtyBasis,
      source: c.source,
      decisionChanging: Boolean(c.itemId && onList.has(c.itemId)),
      canCover: false,
      may_pay: false,
    }
    if (c.confidence === 'high' && c.qtyBasis === 'counted' && c.pack) {
      groups.show.push({ ...row, action: 'show_for_correction', reasonCode: 'BSK-STK-PHOTO-SHOW' })
    } else if (c.confidence === 'low' || c.qtyBasis === 'vague') {
      groups.ask.push({
        ...row,
        action: 'ask_what_and_how_much',
        reasonCode:
          c.confidence === 'low' ? 'BSK-STK-LOW-CONFIDENCE' : 'BSK-STK-UNCONFIRMED-CANDIDATE',
      })
    } else {
      groups.confirm.push({
        ...row,
        action: 'confirm_qty_pack',
        reasonCode: 'BSK-STK-PHOTO-CONFIRM',
      })
    }
  }
  const questions = [...groups.confirm, ...groups.ask].filter(
    (r) =>
      r.decisionChanging || groups.show.length + groups.confirm.length + groups.ask.length <= 12,
  )
  return {
    groups,
    excluded,
    questionCount: questions.length,
    questions: questions.map((r) => r.candidateId),
    message:
      `Seen ${valid.length} item(s): ${groups.show.length} clear, ` +
      `${groups.confirm.length} to confirm, ${groups.ask.length} unclear. ` +
      'Only items that change a buying decision need an answer.',
    reasonCode: 'BSK-STK-PHOTO-CONFIRM',
    may_pay: false,
  }
}

// G-04: use-first meal plan. Deterministic templates matched only against
// stock the owner has in hand (candidates); a template fires only when all
// core ingredients are present. Sorted by earliest use-by first. Calendar
// prompts only — never a food-safety verdict, never an invented date.
export const MEAL_TEMPLATES = Object.freeze([
  {
    id: 'pasta-spinach-sauce',
    name: 'Spinach pasta with pasta sauce and spinach',
    core: ['spinach-pasta', 'pasta-sauce'],
    optional: ['spinach', 'cheese'],
  },
  {
    id: 'pasta-sauce',
    name: 'Pasta with pasta sauce',
    core: ['pasta', 'pasta-sauce'],
    optional: ['spinach', 'cheese'],
  },
  {
    id: 'chicken-rice',
    name: 'Chicken with rice',
    core: ['chicken', 'rice'],
    optional: ['spinach'],
  },
  {
    id: 'pork-rice',
    name: 'Marinated pork with rice',
    core: ['pork', 'rice'],
    optional: ['spinach'],
  },
  { id: 'eggs-bread', name: 'Eggs on bread', core: ['eggs', 'bread'], optional: [] },
  {
    id: 'strawberries-chocolate',
    name: 'Strawberries with chocolate sauce',
    core: ['strawberries', 'chocolate-sauce'],
    optional: [],
  },
])
export function useFirstMealPlan(
  candidates = [],
  now = Date.now(),
  { withinDays = 7, maxMeals = 3 } = {},
) {
  const { candidates: valid } = validateStockCandidates(candidates, now)
  const have = new Map(
    valid.filter((c) => c.itemId && c.qtyEstimate !== 0).map((c) => [c.itemId, c]),
  )
  const useByOf = (id) => have.get(id)?.useBy?.date ?? null
  const meals = MEAL_TEMPLATES.filter((t) => t.core.every((id) => have.has(id)))
    .map((t) => {
      const dates = t.core.map(useByOf).filter(Boolean).sort()
      return {
        id: t.id,
        name: t.name,
        usesIds: [...t.core],
        optionalIds: t.optional.filter((id) => have.has(id)),
        missingOptionalIds: t.optional.filter((id) => !have.has(id)),
        earliestUseBy: dates[0] ?? null,
        provenance: 'use-first-template',
        reasonCode: 'BSK-STK-USE-FIRST-PLAN',
        may_pay: false,
      }
    })
    .sort((a, b) => ((a.earliestUseBy ?? '9999') < (b.earliestUseBy ?? '9999') ? -1 : 1))
    .slice(0, Math.max(0, Math.min(3, maxMeals)))
  const prompts = useFirstPrompts(candidates, now, { withinDays }).prompts
  return {
    meals,
    useFirst: prompts,
    reasonCode: 'BSK-STK-USE-FIRST-PLAN',
    note: 'Templates from stock in hand only. Check labels; Basket gives no food-safety verdict.',
    may_pay: false,
  }
}

// G-05: shopping-list generation. Staples below their minimum and tapped
// meal-gap adds become list items with provenance; unknown/vague stock
// becomes a question, never an add; covered staples are suggested skips for
// owner confirmation. Nothing is ordered; exact-total approval still gates.
export function generateShoppingList({
  profile,
  confirmedStock = [],
  tappedAdds = [],
  neverBuy = [],
} = {}) {
  need(profile && Array.isArray(profile.staples))
  need(Array.isArray(confirmedStock) && confirmedStock.length <= 200)
  need(Array.isArray(tappedAdds) && tappedAdds.length <= 50)
  const blocked = new Set([...(profile.neverBuy ?? []), ...neverBuy])
  const stock = new Map()
  for (const s of confirmedStock) {
    need(s && text(s.id) && text(s.pack) && count(s.qty))
    need(!stock.has(s.id), 'stock_conflict') // never summed
    stock.set(s.id, s)
  }
  const items = [],
    questions = [],
    suggestedSkips = []
  const added = new Set()
  for (const staple of profile.staples) {
    if (blocked.has(staple.id)) continue
    const have = stock.get(staple.id)
    if (!have) {
      questions.push({
        id: staple.id,
        action: 'ask_stock_unknown',
        reasonCode: 'BSK-STK-UNCONFIRMED-CANDIDATE',
        may_pay: false,
      })
      continue
    }
    if (have.pack !== staple.pack) {
      questions.push({
        id: staple.id,
        action: 'ask_pack_mismatch',
        reasonCode: 'BSK-STK-PACK-MISMATCH',
        may_pay: false,
      })
      continue
    }
    if (have.qty >= staple.minQty) {
      suggestedSkips.push({
        id: staple.id,
        action: 'suggest_skip_owner_confirm',
        reasonCode: 'BSK-STK-COVER-CANDIDATE',
        may_pay: false,
      })
      continue
    }
    items.push({
      id: staple.id,
      pack: staple.pack,
      qty: staple.qty,
      provenance: 'staples-below-minimum',
      needsDuplicateCheck: true,
      needsExactTotalApproval: true,
      may_pay: false,
    })
    added.add(staple.id)
  }
  for (const add of tappedAdds) {
    need(add && text(add.id))
    if (blocked.has(add.id) || added.has(add.id)) continue
    items.push({
      id: add.id,
      pack: add.pack ?? null,
      qty: add.qty ?? 1,
      provenance: 'meal-gap-tapped',
      needsDuplicateCheck: true,
      needsExactTotalApproval: true,
      may_pay: false,
    })
    added.add(add.id)
  }
  return {
    items,
    questions,
    suggestedSkips,
    reasonCode: 'BSK-STK-LIST-GENERATED',
    next: questions.length ? 'owner_answer_stock_questions' : 'review_list',
    may_pay: false,
  }
}

// G-06: pilot metrics. Rates with sample size; below 10 shops the pilot is
// explicitly insufficient evidence. Guardrail breaches must stay zero; no
// savings/waste claim is ever derived from skips.
export function pilotMetrics({
  shops = 0,
  candidates = 0,
  corrections = 0,
  questionsAsked = 0,
  skipSuggested = 0,
  skipAccepted = 0,
  skipUndone = 0,
  listGenerated = 0,
  listAccepted = 0,
  useFirstPrompted = 0,
  useFirstActed = 0,
  missedEssentials = null,
  effortSecondsTotal = null,
  guardrailBreaches = 0,
} = {}) {
  for (const v of [
    shops,
    candidates,
    corrections,
    questionsAsked,
    skipSuggested,
    skipAccepted,
    skipUndone,
    listGenerated,
    listAccepted,
    useFirstPrompted,
    useFirstActed,
    guardrailBreaches,
  ])
    need(count(v, 1000000))
  need(missedEssentials === null || count(missedEssentials, 100000))
  need(effortSecondsTotal === null || count(effortSecondsTotal, 10000000))
  const rate = (a, b) => (b ? a / b : null)
  return {
    shops,
    evidenceSufficient: shops >= 10,
    candidateCorrectionRate: rate(corrections, candidates),
    confirmBurdenPerCandidate: rate(questionsAsked, candidates),
    skipAcceptanceRate: rate(skipAccepted, skipSuggested),
    skipUndoRate: rate(skipUndone, skipAccepted),
    listAcceptanceRate: rate(listAccepted, listGenerated),
    useFirstActedRate: rate(useFirstActed, useFirstPrompted),
    missedEssentialsPerShop: missedEssentials === null ? null : rate(missedEssentials, shops),
    effortSecondsPerShop: effortSecondsTotal === null ? null : rate(effortSecondsTotal, shops),
    guardrailBreaches,
    guardrailsOk: guardrailBreaches === 0,
    savingsClaim: null,
    wasteClaim: null,
    reasonCode: 'BSK-STK-PILOT-METRICS',
    may_pay: false,
  }
}
