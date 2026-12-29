import { importIreland, compareReceipt } from './ireland.mjs'

const stores = new Set(['tesco-ie', 'dunnes-ie', 'supervalu-ie'])
const id = (s) => typeof s === 'string' && /^[a-zA-Z0-9_-]{1,80}$/.test(s)
function requireThat(test, reason) {
  if (!test) throw Error(reason)
}

function barcode(s) {
  if (
    typeof s !== 'string' ||
    !/^\d+$/.test(s) ||
    ![8, 12, 13, 14].includes(s.length) ||
    /^0+$/.test(s)
  )
    return null
  const digits = s.split('').reverse()
  return digits.reduce((sum, v, i) => sum + Number(v) * (i % 2 ? 3 : 1), 0) % 10 === 0
    ? s.padStart(14, '0')
    : null
}
// The trusted host owns both its reference catalogue and evidence of physical label review.
export function certify({ products, reviews, simulation }, now = Date.now()) {
  requireThat(
    typeof simulation === 'boolean' &&
      Array.isArray(products) &&
      products.length > 0 &&
      Array.isArray(reviews) &&
      reviews.length > 0 &&
      reviews.length <= 50000,
    'invalid_catalogue',
  )
  const refs = new Map(),
    codes = new Set(),
    seen = new Set(),
    audit = []
  for (const row of products) {
    const code = barcode(row.gtin)
    requireThat(
      id(row.id) &&
        code &&
        !refs.has(row.id) &&
        !codes.has(code) &&
        typeof row.pack === 'string' &&
        row.pack.trim() &&
        row.pack.length <= 32 &&
        Array.isArray(row.claims) &&
        row.claims.every(id),
      'invalid_reference',
    )
    refs.set(row.id, { code, pack: row.pack, claims: [...row.claims] })
    codes.add(code)
  }
  const catalogue = reviews.map((r) => {
    const ref = refs.get(r.id),
      key = r.store + '/' + r.native
    requireThat(ref && stores.has(r.store) && id(r.native) && !seen.has(key), 'ambiguous_mapping')
    requireThat(
      r.simulation === simulation &&
        r.decision === 'verified' &&
        id(r.evidenceId) &&
        id(r.reviewer) &&
        Number.isSafeInteger(r.checkedAt) &&
        r.checkedAt > 0 &&
        r.checkedAt <= now &&
        Number.isSafeInteger(r.validUntil) &&
        r.validUntil > now &&
        r.validUntil - r.checkedAt <= 90 * 86400000,
      'review_required',
    )
    requireThat(ref.code === barcode(r.gtin) && ref.pack === r.pack, 'product_mismatch')
    seen.add(key)
    audit.push({
      store: r.store,
      evidenceId: r.evidenceId,
      reviewer: r.reviewer,
      checkedAt: r.checkedAt,
      validUntil: r.validUntil,
    })
    return {
      store: r.store,
      native: r.native,
      id: r.id,
      sku: r.id,
      pack: ref.pack,
      claims: [...ref.claims],
      verified: true,
    }
  })
  return { catalogue, audit }
}

// Fixed host-provisioned links to a read-only snapshot gateway. No agent-supplied destinations.
export function connect({ sources, simulation, timeoutMs = 5000 }, transport = fetch) {
  requireThat(
    typeof simulation === 'boolean' &&
      Array.isArray(sources) &&
      sources.length > 0 &&
      sources.length <= 3 &&
      new Set(sources.map((s) => s.store)).size === sources.length &&
      Number.isInteger(timeoutMs) &&
      timeoutMs >= 1 &&
      timeoutMs <= 15000,
    'invalid_sources',
  )
  const endpoints = sources.map(({ store, url, credential }) => {
    const u = new URL(url)
    requireThat(
      stores.has(store) &&
        u.protocol === 'https:' &&
        !u.username &&
        !u.password &&
        !u.search &&
        !u.hash &&
        typeof credential === 'function',
      'invalid_endpoint',
    )
    return { store, url: u.href, credential }
  })
  async function snapshot({ store, url, credential }) {
    const signal = AbortSignal.timeout(timeoutMs)
    const stopped = new Promise((_, reject) =>
      signal.addEventListener('abort', () => reject(Error('timeout')), { once: true }),
    )
    const read = async () => {
      const token = await credential()
      requireThat(
        typeof token === 'string' && /^\S+$/.test(token) && !signal.aborted,
        'missing_access',
      )
      const r = await transport(url, {
        method: 'GET',
        redirect: 'error',
        cache: 'no-store',
        credentials: 'omit',
        signal,
        headers: { accept: 'application/json', authorization: 'Bearer ' + token },
      })
      requireThat(
        r.status === 200 &&
          r.headers.get('content-type')?.split(';')[0].trim() === 'application/json',
        'unavailable',
      )
      const parts = []
      let size = 0
      for await (const bytes of r.body) {
        size += bytes.length
        requireThat(size <= 524288, 'too_large')
        parts.push(bytes)
      }
      const feed = JSON.parse(Buffer.concat(parts).toString('utf8'))
      requireThat(
        feed.store === store &&
          feed.simulation === simulation &&
          feed.verified === true &&
          feed.evidence === 'checkout',
        'untrusted_snapshot',
      )
      return feed
    }
    try {
      return await Promise.race([read(), stopped])
    } catch {
      return null
    }
  }
  return async ({ policy, products, reviews, receipt }) => {
    const frozen = structuredClone({ policy, products, reviews })
    // Reject invalid mapping evidence before requesting any retailer data.
    certify({ ...frozen, simulation })
    const responses = await Promise.all(endpoints.map(snapshot))
    const now = Date.now()
    const { catalogue, audit } = certify({ ...frozen, simulation }, now)
    const feeds = responses.filter(Boolean)
    const unavailable = endpoints.filter((_, i) => !responses[i]).map((x) => x.store)
    if (!feeds.length)
      return {
        status: 'blocked',
        reason: 'no_checkout_evidence',
        simulation,
        unavailable,
        may_pay: false,
      }
    const batch = { policy: frozen.policy, catalogue, feeds, simulation }
    const report =
      receipt === undefined ? importIreland(batch, now) : compareReceipt(receipt, batch, now)
    return {
      status: report.plan?.status ?? report.status,
      simulation,
      unavailable,
      report,
      mappings: audit,
      may_pay: false,
    }
  }
}
