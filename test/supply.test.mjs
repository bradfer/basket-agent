import test from 'node:test'
import assert from 'node:assert/strict'
import { pilot } from '../examples/supply.mjs'
import { certify, connect } from '@bradfer/basket-agent/supply'
for (const [field, value] of Object.entries({
  gtin: '12345678',
  simulation: false,
  reviewer: '',
  pack: '2kg',
  decision: 'candidate',
  validUntil: 1,
})) {
  test('reject unsupported mapping ' + field, () => {
    const { request } = pilot()
    request.reviews[0][field] = value
    assert.throws(() => certify({ ...request, simulation: true }))
  })
}
test('reject a different valid barcode and duplicate native mappings', () => {
  const { request } = pilot()
  const x = { ...request, simulation: true }
  x.reviews.push(x.reviews[0])
  assert.throws(() => certify(x), /ambiguous_mapping/)
  x.reviews.pop()
  x.reviews[0].gtin = x.products[1].gtin
  assert.throws(() => certify(x), /product_mismatch/)
})
test('GET only, no credentials in error, surviving quote retains coverage limits', async () => {
  const { config, request, transport } = pilot()
  const r = await connect(config, (url, options) => {
    assert.equal(options.method, 'GET')
    assert.equal(options.redirect, 'error')
    assert.equal(options.headers.authorization, 'Bearer fixture')
    if (url.includes('dunnes')) throw Error('secret')
    return transport(url)
  })(request)
  assert.deepEqual(r.unavailable, ['dunnes-ie'])
  assert.equal(r.report.switchingEstimate, null)
  assert.doesNotMatch(JSON.stringify(r), /secret|Bearer/)
})
test('credentials cannot be sent to non-HTTPS or query URLs', () => {
  for (const url of [
    'http://example.org',
    'https://example.org/?token=x',
    'https://example:pass@example.org',
  ]) {
    const { config } = pilot()
    config.sources[0].url = url
    assert.throws(() => connect(config), /invalid_endpoint/)
  }
})
for (const kind of [
  'guide',
  'unauthorised',
  'wrong_store',
  'html',
  'large',
  'wrong_mode',
  'timeout',
]) {
  test('block all feeds on ' + kind, async () => {
    const { config, request, feeds } = pilot()
    const transport = async (url) => {
      const f = feeds.find((x) => url.includes(x.store))
      if (kind === 'timeout')
        return new Promise((resolve) => setTimeout(() => resolve(Response.json(f)), 50))
      if (kind === 'html') return new Response('login')
      if (kind === 'large') return Response.json({ x: 'x'.repeat(524289) })
      if (kind === 'unauthorised') return new Response(null, { status: 401 })
      return Response.json({
        ...f,
        ...{
          guide: { evidence: 'guide' },
          wrong_store: { store: 'other' },
          wrong_mode: { simulation: false },
        }[kind],
      })
    }
    const r = await connect(
      { ...config, timeoutMs: kind === 'timeout' ? 5 : 5000 },
      transport,
    )(request)
    assert.equal(r.status, 'blocked')
    assert.equal(r.report, undefined)
  })
}
