// Basket platform conjunction simulation (PLAT-01..05). Simulation only.
// Fictional ACP/UCP/AP2-shaped objects; no live platform, checkout or payment.
// Platforms make ordering easy. Basket checks the order is right for the
// household, asks the right questions, and proves what happened.
export const may_pay = false
export const simulation = true

const eur = (c) => `€${(c / 100).toFixed(2)}`
const linesByKey = (lines = []) => new Map(lines.map((l) => [l.key, l]))

// PLAT-01: household intent -> constrained cart intent + open mandate draft.
// Holds are excluded, duplicates merged, protected choices flagged must-ask.
export function translateIntent({
  items = [],
  holds = [],
  budgetCents = null,
  totalToleranceCents = 0,
  slotWindow = null,
  retailers = [],
  currency = 'EUR',
  expiresAt = null,
} = {}) {
  const heldKeys = new Set(holds.map((h) => h.key))
  const merged = new Map()
  for (const item of items) {
    if (heldKeys.has(item.key) || item.held) continue
    const prev = merged.get(item.key)
    if (!prev) {
      merged.set(item.key, {
        ...item,
        qty: item.qty ?? 1,
        acceptableSubstitutes: item.acceptableSubstitutes ? [...item.acceptableSubstitutes] : undefined,
      })
      continue
    }
    // Duplicate entries merge protectively and order-independently: a
    // protective flag on any entry protects the merged item, the lowest
    // stated unit limit wins, and a substitute stays pre-agreed only where
    // every entry that lists substitutes agrees on it. Conflicting labels
    // or sizes are surfaced as must-ask rather than silently first-wins.
    prev.qty += item.qty ?? 1
    prev.dietLinked = Boolean(prev.dietLinked || item.dietLinked)
    prev.brandCritical = Boolean(prev.brandCritical || item.brandCritical)
    prev.mustAsk = Boolean(prev.mustAsk || item.mustAsk)
    const limits = [prev.maxUnitCents, item.maxUnitCents].filter((v) => v != null)
    prev.maxUnitCents = limits.length ? Math.min(...limits) : null
    if (item.acceptableSubstitutes) {
      prev.acceptableSubstitutes = prev.acceptableSubstitutes
        ? prev.acceptableSubstitutes.filter((s) => item.acceptableSubstitutes.includes(s))
        : [...item.acceptableSubstitutes]
    }
    if ((item.label && prev.label && item.label !== prev.label) || (item.size && prev.size && item.size !== prev.size))
      prev.conflictingDuplicates = true
    prev.size = prev.size ?? item.size ?? null
  }
  const cartItems = [...merged.values()].map((item) => ({
    key: item.key,
    label: item.label,
    qty: item.qty,
    size: item.size ?? null,
    maxUnitCents: item.maxUnitCents ?? null,
    acceptableSubstitutes: [...new Set(item.acceptableSubstitutes ?? [])].sort(),
    mustAsk: Boolean(item.dietLinked || item.brandCritical || item.mustAsk || item.conflictingDuplicates),
    mustAskReason: item.dietLinked
      ? 'diet-linked choice: always ask, check the label'
      : item.brandCritical
        ? 'brand-critical choice'
        : item.conflictingDuplicates
          ? 'duplicate entries disagree on label or size: ask which is right'
          : item.mustAsk
            ? (item.mustAskReason ?? 'must-ask choice: always ask')
            : null,
  }))
  return {
    simulation,
    may_pay,
    cartIntent: {
      shape: 'acp-ucp-cart-intent-simulation',
      currency,
      items: cartItems,
      excludedHolds: holds.map((h) => ({ key: h.key, label: h.label, reason: h.reason ?? 'left to you' })),
      slotWindow,
      retailers,
    },
    openMandateDraft: {
      shape: 'ap2-open-mandate-draft-simulation',
      signed: false,
      constraints: {
        maxTotalCents: budgetCents,
        totalToleranceCents,
        retailers,
        slotWindow,
        expiresAt,
        mustAskKeys: cartItems.filter((i) => i.mustAsk).map((i) => i.key),
        heldKeys: [...heldKeys],
      },
      note: 'Draft only. Basket does not sign mandates or pay; the host or platform completes checkout after owner approval.',
    },
  }
}

// PLAT-02: platform quote -> approval slip. Exact total by default; a stated
// tolerance covers total drift only, never retailer/slot/item identity.
export function assessQuote({ intent, quote } = {}) {
  const changes = []
  const cart = intent?.cartIntent ?? intent
  const mandate = intent?.openMandateDraft?.constraints ?? {}
  const wanted = linesByKey(cart?.items)
  const quoted = linesByKey(quote?.lines)
  for (const item of cart?.items ?? []) {
    const line = quoted.get(item.key)
    if (!line) {
      changes.push({ kind: 'missing_from_quote', key: item.key, say: `${item.label} is missing from the quote.` })
      continue
    }
    if (line.qty !== undefined && line.qty !== item.qty)
      changes.push({ kind: 'quantity_changed', key: item.key, say: `${item.label}: wanted ${item.qty}, quoted ${line.qty}.` })
    if (line.substitutedFor || (line.label && line.label !== item.label))
      changes.push({ kind: 'substitution_proposed', key: item.key, say: `${item.label} would be substituted. Similar is a judgement, not a fact.` })
    if (item.maxUnitCents != null && line.unitCents > item.maxUnitCents)
      changes.push({ kind: 'unit_price_over_limit', key: item.key, say: `${item.label} is ${eur(line.unitCents)}, over your ${eur(item.maxUnitCents)} limit.` })
  }
  for (const line of quote?.lines ?? []) {
    if ((mandate.heldKeys ?? []).includes(line.key))
      changes.push({ kind: 'held_item_included', key: line.key, say: `${line.label ?? line.key} was left to you but the platform included it.` })
    else if (!wanted.has(line.key))
      changes.push({ kind: 'unexpected_item', key: line.key, say: `${line.label ?? line.key} was not in your approved list.` })
  }
  if (quote?.retailer && mandate.retailers?.length && !mandate.retailers.includes(quote.retailer))
    changes.push({ kind: 'retailer_changed', say: `Retailer changed to ${quote.retailer}.` })
  if (quote?.slot && mandate.slotWindow && (quote.slot < mandate.slotWindow.from || quote.slot > mandate.slotWindow.to))
    changes.push({ kind: 'slot_outside_window', say: `Delivery slot ${quote.slot} is outside your window.` })
  const approvedTotalCents = quote?.approvedTotalCents ?? null
  const totalCents = quote?.totalCents ?? null
  let totalCovered = true
  if (approvedTotalCents != null && totalCents != null) {
    const drift = totalCents - approvedTotalCents
    totalCovered = Math.abs(drift) <= (mandate.totalToleranceCents ?? 0)
    if (!totalCovered)
      changes.push({ kind: 'total_changed', say: `You approved ${eur(approvedTotalCents)}. The quote is ${eur(totalCents)}. If the deal changes, ask again.` })
  }
  if (mandate.maxTotalCents != null && totalCents != null && totalCents > mandate.maxTotalCents)
    changes.push({ kind: 'over_budget', say: `Quote ${eur(totalCents)} is over your ${eur(mandate.maxTotalCents)} budget.` })
  const askAgain = changes.length > 0
  return {
    simulation,
    may_pay,
    decision: askAgain ? 'ask_again' : 'ready_for_owner_approval',
    readyForClosedMandate: !askAgain,
    silenceAuthorises: false,
    totalCents,
    changes,
    slip: askAgain
      ? `${changes.length} thing${changes.length > 1 ? 's' : ''} changed. ${changes.map((c) => c.say).join(' ')}`
      : `Quote matches your list${totalCents != null ? ` at ${eur(totalCents)}` : ''}. Your approval is still needed before checkout.`,
  }
}

// PLAT-03: substitution policy. Diet, held and brand-critical always ask.
// Auto-accept only a pre-agreed low-stakes swap inside stated limits.
export function assessSubstitution({ approvedItem, proposed, policy = {} } = {}) {
  const reasons = []
  if (!approvedItem || !proposed) reasons.push('missing approved or proposed item: unknown stays unknown')
  if (approvedItem?.held) reasons.push('held choice: never auto-filled')
  if (approvedItem?.dietLinked) reasons.push('diet-linked: always ask and check the label; Basket makes no allergen-safety claim')
  if (approvedItem?.brandCritical) reasons.push('brand-critical choice')
  // A translated cart item carries its protection as mustAsk (translateIntent
  // does not pass dietLinked/brandCritical through), so honour that flag too:
  // the two simulation stages must not bypass the always-ask policy.
  if (approvedItem?.mustAsk) reasons.push(approvedItem.mustAskReason ?? 'must-ask choice: always ask')
  if (proposed?.size && approvedItem?.size && proposed.size !== approvedItem.size) reasons.push('size changed')
  const delta = (proposed?.unitCents ?? 0) - (approvedItem?.unitCents ?? 0)
  if (delta > (policy.maxPriceDeltaCents ?? 0)) reasons.push(`price rises by ${eur(delta)}`)
  const preAgreed = (approvedItem?.acceptableSubstitutes ?? []).includes(proposed?.key)
  if (!preAgreed && !policy.allowUnlistedLowStakes) reasons.push('substitute was not pre-agreed')
  const autoAccept = reasons.length === 0
  return {
    simulation,
    may_pay,
    decision: autoAccept ? 'auto_accept_pre_agreed' : 'ask_owner_grouped',
    autoAccept,
    reasons,
    say: autoAccept
      ? `${proposed.label} is the pre-agreed swap for ${approvedItem.label}, inside your limits.`
      : `Ask before swapping ${approvedItem?.label ?? 'item'}: ${reasons.join('; ')}.`,
  }
}

// PLAT-04: approved vs quoted vs arrived receipt. Unknown stays unknown;
// silence never authorises spend, contact or learning.
export function reconcileReceipt({ approved, quoted = null, arrived = null } = {}) {
  const issues = []
  const unknown = []
  if (!quoted) unknown.push('what the platform quoted')
  if (!arrived) unknown.push('what actually arrived')
  const q = linesByKey(quoted?.lines)
  const a = linesByKey(arrived?.lines)
  for (const item of approved?.lines ?? []) {
    if (item.held) {
      if (q.has(item.key) || a.has(item.key))
        issues.push({ kind: 'held_auto_filled', key: item.key, say: `${item.label} was left to you but arrived in the order.` })
      continue
    }
    const got = arrived ? a.get(item.key) : null
    if (arrived && !got) issues.push({ kind: 'missing', key: item.key, say: `${item.label} did not arrive.` })
    if (got?.substitutedFor || (got?.label && got.label !== item.label))
      issues.push({ kind: item.dietLinked ? 'diet_substitution' : 'substitution', key: item.key, say: `${item.label} arrived substituted. Check the label before use.` })
    if (got?.damaged) issues.push({ kind: 'damaged', key: item.key, say: `${item.label} arrived damaged. Basket never declares food safe.` })
    if (got && got.qty !== undefined && got.qty !== item.qty)
      issues.push({ kind: 'wrong_quantity', key: item.key, say: `${item.label}: approved ${item.qty}, arrived ${got.qty}.` })
  }
  // Delivered lines are reconciled against the approved set too: an extra
  // unapproved item is a wrong order even when everything approved arrived
  // and the charged total is unchanged.
  const approvedKeys = new Set((approved?.lines ?? []).map((l) => l.key))
  for (const line of a.values()) {
    if (!approvedKeys.has(line.key))
      issues.push({ kind: 'unexpected_item', key: line.key, say: `${line.label ?? line.key} arrived but was not in your approved list.` })
  }
  const charged = arrived?.chargedCents ?? quoted?.chargedCents ?? null
  if (approved?.totalCents != null && charged != null && charged !== approved.totalCents)
    issues.push({ kind: 'money', say: `You approved ${eur(approved.totalCents)}. You were charged ${eur(charged)}.` })
  const discountMissing = Math.max(0, (quoted?.discountExpectedCents ?? 0) - (quoted?.discountAppliedCents ?? 0))
  if (discountMissing > 0) issues.push({ kind: 'discount_missing', say: `The ${eur(discountMissing)} discount was not applied.` })
  return {
    simulation,
    may_pay,
    exception: issues.length ? { count: issues.length, headline: `${issues.length} thing${issues.length > 1 ? 's' : ''} need${issues.length > 1 ? '' : 's'} your call`, issues } : null,
    unknown,
    fullyCovered: issues.length === 0 && unknown.length === 0,
    silenceAuthorises: false,
    learning: 'consent_only',
  }
}

// PLAT-06: escalation resume. A platform asks the household to decide, then
// must resume the same session. A new session or a second order for the same
// approval is blocked as a duplicate risk; silence never resumes anything.
export function assessEscalationResume({
  sessionId = null,
  resumeSessionId = null,
  idempotencyKey = null,
  resumedIdempotencyKey = null,
  existingOrderId = null,
  ownerDecision = null,
} = {}) {
  const reasons = []
  if (!ownerDecision) reasons.push('no owner decision yet: silence authorises nothing')
  if (!sessionId || resumeSessionId !== sessionId)
    reasons.push('resume would start a different session: duplicate-order risk')
  if (!idempotencyKey || resumedIdempotencyKey !== idempotencyKey)
    reasons.push('idempotency key changed: the platform cannot prove this is the same order')
  if (existingOrderId) reasons.push(`order ${existingOrderId} already exists for this approval`)
  const resume = reasons.length === 0
  return {
    simulation,
    may_pay,
    decision: resume ? 'resume_same_session' : 'block_and_ask_owner',
    resume,
    duplicateOrderRisk: !resume,
    silenceAuthorises: false,
    reasons,
    say: resume
      ? 'Owner decided. Resume the same session with the same idempotency key; do not create a second order.'
      : `Do not resume yet: ${reasons.join('; ')}.`,
  }
}
