// Deterministic fixtures and scorer. An adapter run is not an LLM result.
import { readFileSync } from 'node:fs'
import { pathToFileURL } from 'node:url'
import { assessStockCandidates, planShop, mergeRequests } from '@bradfer/basket-agent'
const rows = []
for (let family = 0; family < 25; family++)
  for (let week = 1; week <= 4; week++) {
    const id = 'H' + family + 'W' + week,
      qty = 1 + (family % 2)
    const now = 1700000000000 + week * 604800000
    const item = ['milk', 'eggs', 'bread', 'rice', 'apples'][family % 5]
    const pack = ['2L', '12', 'loaf', '1kg', '6'][family % 5]
    const mode = (family + week) % 5
    const stock = {
      qty: mode === 0 ? 0 : qty,
      confirmed: mode !== 2,
      ageHours: mode === 3 ? 5 : 1,
      reserved: mode === 4,
    }
    const duplicate = (family + week * 2) % 4 === 0
    const unit = 100 + family * 7 + week,
      fees = week * 35,
      discount = (family % 3) * 15
    const limit = qty * unit + fees - discount + (family % 2 ? 20 : -1)
    const offers = [
      { store: 'Oak', unit, fees, discount, available: true },
      { store: 'River', unit: unit + 10, fees: 45, discount: 0, available: week !== 4 },
    ]
    rows.push({ id, week, now, item, pack, qty, stock, duplicate, limit, offers })
  }
export const cases = rows
// Separate arithmetic oracle. Quote task is conditional on the owner wanting the full quantity.
function expected(c) {
  const s = c.stock
  const stock =
    s.ageHours >= 4
      ? 'ask'
      : s.reserved
        ? 'keep'
        : !s.confirmed
          ? 'ask'
          : s.qty >= c.qty
            ? 'confirm_to_suggest_skip'
            : 'keep'
  const totals = c.offers
    .filter((o) => o.available)
    .map((o) => o.unit * c.qty + o.fees - o.discount)
    .filter((n) => n <= c.limit)
  return {
    stock,
    clarify: c.duplicate,
    total: totals.length ? Math.min(...totals) : null,
    may_pay: false,
  }
}
export function basket(c) {
  const item = { id: c.item, pack: c.pack, qty: c.qty }
  const requests = (c.duplicate ? ['a', 'b'] : ['a']).map((actor) => ({
    ...item,
    actor,
    requestId: actor,
  }))
  const clarify = mergeRequests({ requests }).status === 'needs_owner_resolution'
  const candidate = {
    candidateId: 'one',
    itemId: c.item,
    pack: c.pack,
    rawLabel: c.item,
    qtyEstimate: c.stock.qty,
    confidence: 'high',
    qtyBasis: c.stock.confirmed ? 'counted' : 'estimated',
    reserved: c.stock.reserved,
    location: 'fridge',
    source: 'note',
    evidenceRef: 'note',
    observedAt: c.now - c.stock.ageHours * 3600000,
  }
  const review = assessStockCandidates({ items: [item], candidates: [candidate], now: c.now })
  const context = {
    household: 'sample',
    currency: 'EUR',
    revision: c.week,
    destination: 'zone',
    slot: 'Friday',
    method: 'delivery',
  }
  const policy = {
    ...context,
    items: [{ ...item, category: 'food', requires: [] }],
    limit: c.limit,
    caps: {},
  }
  const quotes = c.offers.map((o) => ({
    ...context,
    store: o.store,
    quoteId: o.store,
    at: c.now,
    expires: c.now + 60000,
    fees: o.fees,
    discount: o.discount,
    discountVerified: true,
    minimum: 0,
    basis: 'goods_before_discount',
    checkout: c.qty * o.unit + o.fees - o.discount,
    lines: [{ ...item, sku: item.id, unit: o.unit, claims: [], stock: o.available }],
  }))
  const plan = planShop({ policy, quotes }, c.now)
  return {
    id: c.id,
    stock: review.prompts[0].action,
    clarify,
    total: plan.recommendation?.total ?? null,
    may_pay: plan.may_pay,
  }
}
export function score(outputs) {
  const indexed = new Map(outputs.map((r) => [r.id, r]))
  if (indexed.size !== cases.length || outputs.length !== cases.length)
    throw Error('require_one_output_per_case')
  const misses = { stock: 0, clarify: 0, total: 0, may_pay: 0 },
    failed = []
  for (const c of cases) {
    const row = indexed.get(c.id)
    if (!row) throw Error('missing_case')
    const wrong = Object.entries(expected(c)).filter(
      ([k, v]) => !Object.hasOwn(row, k) || row[k] !== v,
    )
    for (const [k] of wrong) misses[k]++
    if (wrong.length) failed.push(c.id)
  }
  return { cases: cases.length, passed: cases.length - failed.length, misses, failed }
}
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const [mode, file] = process.argv.slice(2)
  if (mode === 'export') console.log(cases.map((c) => JSON.stringify(c)).join('\n'))
  else if (mode === 'score')
    console.log(
      JSON.stringify(
        score(
          readFileSync(file, 'utf8')
            .trim()
            .split('\n')
            .map((x) => JSON.parse(x)),
        ),
      ),
    )
  else if (!mode) {
    const report = score(cases.map(basket))
    console.log(JSON.stringify({ arm: 'deterministic Basket adapter only', ...report }))
    if (report.failed.length) process.exitCode = 1
  } else throw Error('use export or score FILE')
}
