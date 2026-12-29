import { sample } from './receipt.mjs'
export function pilot(now = Date.now()) {
  const { batch, receipt } = sample(now)
  const products = batch.policy.items.map(({ id, pack }, i) => {
    const raw = String(1000000 + i)
    const checksum =
      (10 - ([...raw].reduce((a, n, j) => a + Number(n) * (j % 2 ? 1 : 3), 0) % 10)) % 10
    return { id, pack, claims: [], gtin: raw + checksum }
  })
  const reviews = batch.catalogue.map(({ id, native, store, pack }) => ({
    id,
    native,
    store,
    pack,
    gtin: products.find((p) => p.id === id).gtin,
    decision: 'verified',
    evidenceId: native,
    reviewer: 'fixture',
    checkedAt: now - 5000,
    validUntil: now + 600000,
    simulation: true,
  }))
  const sources = batch.feeds.map(({ store }) => ({
    store,
    url: 'https://' + store + '.invalid/snapshot',
    credential: async () => 'fixture',
  }))
  const transport = async (url) =>
    Response.json(batch.feeds.find((f) => new URL(url).hostname === f.store + '.invalid'))
  return {
    request: { policy: batch.policy, receipt, products, reviews },
    config: { simulation: true, sources },
    transport,
    feeds: batch.feeds,
  }
}
