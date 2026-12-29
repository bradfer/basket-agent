import { createHash } from 'node:crypto'
// Trusted host only. Never accept permissions or catalogue attestations from an agent.
import { certify } from './supply.mjs'
import { importIreland, readReceipt } from './ireland.mjs'

const stores = new Set(['tesco-ie', 'dunnes-ie', 'supervalu-ie'])
const id = (x) => typeof x === 'string' && /^[a-zA-Z0-9_-]{1,80}$/.test(x)
const cents = Number.isSafeInteger
const safe = { may_pay: false, realisedSavings: null }

// Bind a private reconciliation function to the exact evidence observed at selection.
// Nothing here sends an order, writes a receipt or calls a merchant.
export function assessCheckout(input, now = Date.now()) {
  const { policy, products, reviews, simulation, feeds, permissions, expected } =
    structuredClone(input)
  if (
    !cents(now) ||
    now <= 0 ||
    typeof simulation !== 'boolean' ||
    !Array.isArray(expected) ||
    !expected.length ||
    new Set(expected).size !== expected.length ||
    !expected.every((x) => stores.has(x)) ||
    !Array.isArray(feeds) ||
    !Array.isArray(permissions)
  )
    throw Error('invalid_evidence')
  const audit = [],
    accepted = [],
    rights = []
  const { catalogue, audit: mappings } = certify({ products, reviews, simulation }, now)
  for (const store of expected) {
    const grants = permissions.filter((g) => g?.store === store)
    const rows = feeds.filter((f) => f?.store === store)
    const exclude = (reason) => audit.push({ store, decision: 'excluded', reason })
    const [grant] = grants,
      [feed] = rows
    if (
      grants.length !== 1 ||
      grant.simulation !== simulation ||
      grant.use !== 'private_comparison' ||
      !id(grant.reference) ||
      !cents(grant.from) ||
      grant.from <= 0 ||
      grant.from > now ||
      !cents(grant.until) ||
      grant.until <= now ||
      grant.revoked !== false
    ) {
      exclude('permission_required')
    } else if (!rows.length) exclude('unavailable')
    else if (
      rows.length !== 1 ||
      !id(feed.quoteId) ||
      feeds.filter((x) => x?.quoteId === feed.quoteId).length !== 1
    )
      exclude('ambiguous_source')
    else if (
      feed.simulation !== simulation ||
      feed.verified !== true ||
      feed.evidence !== 'checkout' ||
      !cents(feed.at) ||
      feed.at < grant.from
    )
      exclude('checkout_required')
    else {
      accepted.push(feed)
      rights.push({ store, reference: grant.reference, until: grant.until })
    }
  }
  const result = accepted.length
    ? importIreland({ policy, catalogue, feeds: accepted, simulation }, now)
    : null
  if (result) audit.push(...result.audit)
  const eligible = result?.quotes.length ?? 0
  const base = {
    ...safe,
    simulation,
    checkedAt: now,
    eligible,
    expected: expected.length,
    audit,
    rights,
  }
  if (eligible < 2)
    return {
      report: { ...base, status: 'withheld', reason: 'need_two_complete_quotes', selection: null },
    }
  // Price comparison always selects the cheapest complete shop. A preferred-store
  // threshold belongs to household planning and cannot change the price ranking.
  const ranked = [...result.quotes].sort(
    (a, b) => a.checkout - b.checkout || a.store.localeCompare(b.store),
  )
  const [best, next] = ranked
  const source = accepted.find((f) => f.quoteId === best.quoteId)
  const comparable = accepted.filter((f) => ranked.some((q) => q.quoteId === f.quoteId))
  const expiry = Math.min(
    ...ranked.map((q) => q.expires),
    ...rights.filter((g) => comparable.some((f) => f.store === g.store)).map((g) => g.until),
    ...mappings.map((m) => m.validUntil),
  )
  // Slip evidence grade (DIST-R3): only checkout-verified quotes can win.
  // Catalogue-indicative prices may shortlist a challenger, never crown
  // one; they are excluded above with reason checkout_required.
  const report = {
    ...base,
    status: 'comparison',
    currency: 'EUR',
    validUntil: expiry,
    selection: {
      store: source.store,
      total: best.checkout,
      fees: best.fees,
      discount: best.discount,
      evidenceGrade: 'checkout-verified',
    },
    nextDifference: next.checkout - best.checkout,
    totals: ranked.map((q) => ({
      store: accepted.find((f) => f.quoteId === q.quoteId).store,
      total: q.checkout,
      evidenceGrade: 'checkout-verified',
    })),
  }

  // One final receipt per selection. A retry returns the same result without a second write.
  let completed
  function reconcile(tsv, at = Date.now()) {
    const hold = (reason) => ({ ...safe, simulation, status: 'withheld', reason, variance: null })
    if (typeof tsv !== 'string' || tsv.length > 65536) return hold('invalid_receipt')
    const fingerprint = createHash('sha256').update(tsv).digest('hex')
    if (completed)
      return completed.fingerprint === fingerprint
        ? structuredClone(completed.value)
        : hold('already_reconciled')
    if (!cents(at) || at < now) return hold('invalid_clock')
    let r
    try {
      r = readReceipt(tsv, at)
    } catch {
      return hold('invalid_receipt')
    }
    if (
      r.simulation !== simulation ||
      r.store !== source.store ||
      r.household !== policy.household ||
      r.zone !== policy.destination ||
      r.method !== policy.method ||
      r.at < now
    )
      return hold('receipt_context')
    if (r.lines.length !== source.lines.length) return hold('different_basket')
    for (const line of r.lines) {
      const original = source.lines.find((x) => x.native === line.native)
      if (!original || line.qty !== original.qty || line.pack !== original.pack)
        return hold('different_basket')
    }
    const goods = source.lines.reduce((sum, l) => sum + l.unit * l.qty, 0)
    const parts = {
      goods: r.goods - goods,
      fees: r.fees - best.fees,
      discount: best.discount - r.discount,
    }
    const variance = r.paid - best.checkout
    if (parts.goods + parts.fees + parts.discount !== variance) return hold('unexplained_variance')
    const value = {
      ...safe,
      simulation,
      status: 'reconciled',
      currency: 'EUR',
      paid: r.paid,
      quoted: best.checkout,
      variance,
      parts,
    }
    completed = { fingerprint, value }
    return structuredClone(value)
  }
  return { report, reconcile }
}
