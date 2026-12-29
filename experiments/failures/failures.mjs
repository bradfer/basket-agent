// Basket unsuccessful outcomes FAIL-01..06. Simulation only, fictional data.
// No live retailer, ordering, payment or refund. may_pay=false.
// Loop: approved -> ordered -> arrived -> checked -> put right -> learned.
export const may_pay = false
const eur = (c) => `€${(c / 100).toFixed(2)}`
const byKey = (lines = []) => new Map(lines.map((l) => [l.key, l]))

// FAIL-01/02/03/04: three-record comparison -> one grouped exception.
export function compareShop({ approved, shopSays = null, arrived = null } = {}) {
  const issues = []
  const unknown = []
  const uncovered = []
  const aLines = approved?.lines ?? []
  const held = new Set(aLines.filter((l) => l.held).map((l) => l.key))
  const shop = byKey(shopSays?.lines)
  const arr = byKey(arrived?.lines)
  if (!shopSays) unknown.push('what the shop says happened')
  if (!arrived) unknown.push('what actually arrived')
  if (shopSays && shopSays.chargedCents == null) unknown.push('final charged total')

  for (const a of aLines) {
    if (held.has(a.key)) {
      // Held: never auto-filled; if shop included it, that's an issue.
      if (shop.has(a.key))
        issues.push({ kind: 'held_auto_filled', key: a.key, severity: 'high',
          say: `${a.label} was left to you but the shop included it.`,
          action: 'ask_owner' })
      else uncovered.push({ key: a.key, label: a.label, reason: 'left to you' })
      continue
    }
    const s = shopSays ? shop.get(a.key) : null
    if (shopSays && !s) {
      issues.push({ kind: 'unavailable', key: a.key, severity: 'medium',
        say: `${a.label} wasn't available. Nothing was substituted.`,
        action: a.fallback ? 'offer_fallback' : 'ask_owner', fallback: a.fallback ?? null })
      uncovered.push({ key: a.key, label: a.label, reason: 'unavailable' })
      continue
    }
    const gotLine = arrived ? arr.get(a.key) : null
    // Identity is checked on what arrived as well as what the shop says:
    // a correct shop record does not clear a substituted arrival. A
    // missing label/size on a line is unknown, not a substitution.
    const identityDiffers = (line) =>
      !!line &&
      (!!line.substitutedFor ||
        (line.label !== undefined && line.label !== a.label) ||
        (line.size !== undefined && line.size !== a.size))
    const subLine = identityDiffers(s) ? s : identityDiffers(gotLine) ? gotLine : null
    if (subLine) {
      const diet = !!a.dietLinked
      issues.push({ kind: diet ? 'diet_substitution' : 'substitution', key: a.key,
        severity: diet ? 'critical' : 'medium',
        say: diet
          ? `Don't use the substituted ${a.label} — it differs from the usual. Check the label.`
          : `${a.label} was substituted${subLine.size !== undefined && subLine.size !== a.size ? ` (${a.size} -> ${subLine.size})` : ''}.`,
        // Tolerance covers price, not identity. Diet always asks.
        action: 'ask_owner', autoAccept: false })
      if (diet) uncovered.push({ key: a.key, label: a.label, reason: 'diet substitution quarantined' })
    }
    if (s && s.qty !== undefined && s.qty !== a.qty)
      issues.push({ kind: 'short_quantity', key: a.key, severity: 'medium',
        say: `${a.label}: approved qty ${a.qty}, shop says qty ${s.qty}.`,
        action: 'ask_owner' })
    if (arrived && s && !arr.has(a.key)) {
      issues.push({ kind: 'missing', key: a.key, severity: 'medium',
        say: `${a.label} didn't arrive.${shopSays.chargedCents == null ? ' Whether you were charged is unknown.' : ''}`,
        action: 'refund_evidence' })
      uncovered.push({ key: a.key, label: a.label, reason: 'missing on arrival' })
    }
    const got = arrived ? arr.get(a.key) : null
    if (got?.damaged)
      issues.push({ kind: 'damaged', key: a.key, severity: 'medium',
        say: `${a.label} arrived damaged/spoiled. If in doubt, throw it — Basket never declares food safe.`,
        action: 'refund_evidence' })
    if (got && got.qty !== (s?.qty ?? a.qty))
      issues.push({ kind: 'wrong_quantity', key: a.key, severity: 'low',
        say: `${a.label}: expected ${s?.qty ?? a.qty}, arrived ${got.qty}.`, action: 'ask_owner' })
  }

  // FAIL-03 money truth
  let money = null
  if (approved && shopSays?.chargedCents != null) {
    const diff = shopSays.chargedCents - approved.totalCents
    const discountMissing =
      (shopSays.discountExpectedCents ?? 0) - (shopSays.discountAppliedCents ?? 0)
    money = { approvedCents: approved.totalCents, chargedCents: shopSays.chargedCents,
      diffCents: diff, discountMissingCents: Math.max(0, discountMissing) }
    if (diff !== 0 || discountMissing > 0)
      issues.push({ kind: 'money', severity: 'medium',
        say: `You approved ${eur(approved.totalCents)}. The shop charged ${eur(shopSays.chargedCents)}.` +
          (discountMissing > 0 ? ` The ${eur(discountMissing)} discount wasn't applied.` : ''),
        action: 'refund_evidence' })
  }
  if (shopSays?.late)
    issues.push({ kind: 'late', severity: 'low', say: 'Delivery ran past its slot.',
      action: 'replan_from_home', reorder: false })

  issues.sort((x, y) => ({ critical: 0, high: 1, medium: 2, low: 3 })[x.severity] -
    ({ critical: 0, high: 1, medium: 2, low: 3 })[y.severity])
  return {
    // One grouped exception, never a drip.
    exception: issues.length
      ? { count: issues.length, headline: `${issues.length} thing${issues.length > 1 ? 's' : ''} need${issues.length > 1 ? '' : 's'} your call`,
          issues }
      : null,
    uncovered, unknown, money,
    fullyCovered: issues.length === 0 && unknown.length === 0 && uncovered.length === 0,
    // Silence never authorises a fix that spends or contacts a retailer.
    silenceAuthorises: false, may_pay,
  }
}

// FAIL-03/05: open items — refunds expected, returns, uncovered. Close by evidence/word only.
export function createOpenItems() {
  const items = []
  return {
    add(item) { items.push({ status: 'open', ...item }); return item },
    list: () => items.filter((i) => i.status === 'open'),
    weeklyReview: () => items.filter((i) => i.status === 'open')
      .map((i) => `${i.kind}: ${i.label}${i.cents ? ` ${eur(i.cents)}` : ''} since ${i.since ?? 'unknown'}`),
    close(label, by) {
      if (!['evidence', 'owner_word'].includes(by)) return false // never by timeout
      const i = items.find((x) => x.label === label && x.status === 'open')
      if (i) i.status = 'closed'
      return !!i
    },
  }
}

// FAIL-03: evidence pack + draft retailer message. Exact-words approval before sending.
export function refundPack({ approved, chargedCents, missing = [] }) {
  const text = `Hello, my order total was approved at ${eur(approved.totalCents)} and charged at ${eur(chargedCents)}.` +
    (missing.length ? ` Missing: ${missing.join(', ')}.` : '') +
    ' Please refund the difference. Thank you.'
  return { draft: text, sendRequiresExactApproval: true, sent: false, refundPromised: false }
}

// FAIL-04: 30-second grouped arrival check.
export function arrivalCheck(answer, flagged = []) {
  if (answer === 'all_fine') return { confirmed: true, issues: [] }
  return { confirmed: false, issues: flagged }
}

// FAIL-06: learn from repeats; count Basket's own misses too. Proposals only, consent required.
export function learnFromFailures(history = []) {
  const counts = {}
  for (const h of history) counts[h.kind + ':' + (h.key ?? '')] = (counts[h.kind + ':' + (h.key ?? '')] ?? 0) + 1
  const proposals = []
  for (const [k, n] of Object.entries(counts)) {
    if (n < 2) continue
    const [kind, key] = k.split(':')
    if (kind === 'unavailable') proposals.push({ type: 'fallback_rule', key, requiresConsent: true })
    if (kind === 'substitution') proposals.push({ type: 'standing_permission', key, dietLinkedExcluded: true, requiresConsent: true })
    if (kind === 'basket_miss') proposals.push({ type: 'own_miss_review', key, countedInLedger: true })
  }
  return { proposals, basketMisses: history.filter((h) => h.kind === 'basket_miss').length }
}
