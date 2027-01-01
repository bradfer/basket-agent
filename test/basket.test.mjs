import test from 'node:test'
import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { demo } from '../skills/family-shopping/scripts/demo.mjs'
import {
  planShop,
  household,
  mergeRequests,
  compareCart,
} from '../skills/family-shopping/scripts/core.mjs'
const cli = 'skills/family-shopping/scripts/basket.mjs'
test('same three quotes as the hosted demo', () => {
  const r = planShop(demo())
  assert.deepEqual(
    r.quotes.map((x) => x.total),
    [5380, 5709, 6020],
  )
  assert.equal(r.remaining, 1620)
  assert.equal(r.alternative.difference, 329)
  assert.equal(r.may_pay, false)
})
test('threshold can preserve a slightly more expensive usual store', () => {
  const d = demo()
  d.quotes[0].discount = 0
  d.quotes[0].checkout += 500
  assert.equal(planShop(d).reason, 'below_switch_threshold')
  d.policy.switchSaving = 171
  assert.equal(planShop(d).recommendation.store, 'River Grocer')
})
for (const [name, mutate] of Object.entries({
  expired: (q) => (q.expires = 0),
  missing: (q) => q.lines.pop(),
  duplicate: (q) => (q.lines[0] = q.lines[1]),
  fee: (q) => (q.fees = null),
  stock: (q) => (q.lines[0].stock = false),
  pack: (q) => (q.lines[0].pack = '1L'),
  swap: (q) => (q.lines[0].sku = 'skim'),
  slot: (q) => (q.slot = 'tomorrow'),
  area: (q) => (q.destination = 'zone-2'),
  minimum: (q) => (q.minimum = 6000),
  mismatch: (q) => q.checkout++,
  revision: (q) => q.revision++,
  household: (q) => (q.household = 'another'),
  currency: (q) => (q.currency = 'USD'),
  budget: (q, p) => (p.limit = 5300),
  category: (q, p) => (p.caps.home = 729),
  claims: (q, p) => (p.items[0].requires = ['organic']),
  voucher: (q) => (q.discountVerified = false),
})) {
  test('fail closed on ' + name, () => {
    const d = demo()
    d.quotes = d.quotes.slice(0, 1)
    mutate(d.quotes[0], d.policy)
    assert.equal(planShop(d).status, 'blocked')
  })
}
test('one allowed alternative with price bound', () => {
  const d = demo()
  d.quotes[0].lines[0].sku = 'whole-b'
  d.policy.items[0].alternatives = [{ sku: 'whole-b', maxUnit: 225 }]
  assert.equal(planShop(d).quotes[0].swaps.length, 1)
  d.policy.items[0].alternatives[0].maxUnit--
  assert.equal(planShop(d).quotes[0].eligible, false)
})
test('duplicate intent remains unresolved', () => {
  const requests = ['a', 'b'].map((actor) => ({
    actor,
    id: 'milk',
    requestId: actor,
    qty: 1,
    pack: '1L',
  }))
  assert.equal(mergeRequests({ requests }).status, 'needs_owner_resolution')
})
const setup = () => {
  const d = demo(),
    s = household(d.policy, { a: 'contributor', b: 'contributor', owner: 'owner' })
  const cart = planShop(d).recommendation
  const approve = { type: 'approve', revision: 1, cart, key: 'approve', quotes: d.quotes }
  const req = { type: 'request', revision: 1, key: 'req', item: { id: 'milk', pack: '2L', qty: 1 } }
  return { d, s, cart, approve, req }
}
test('agents cannot approve or silently overwrite', () => {
  const { s, approve, req } = setup()
  assert.throws(() => s.dispatch('a', approve), /owner_only/)
  assert.throws(() => s.dispatch('x', req), /access_denied/)
  s.dispatch('a', req)
  assert.equal(s.dispatch('a', req).replayed, true)
  assert.throws(() => s.dispatch('b', req), /stale_revision/)
  assert.throws(() => s.dispatch('a', { ...req, item: {} }), /key_reused/)
  assert.equal(s.read().requests.length, 1)
})
test('late request cancels previous approval', () => {
  const { s, approve, req, cart } = setup()
  s.dispatch('owner', approve)
  assert.throws(() => s.dispatch('b', req), /stale_revision/)
  s.dispatch('b', { ...req, revision: 2 })
  assert.equal(s.consume(cart).matched, false)
})
test('changed cart stops and consumes approval', () => {
  const { s, approve, d, cart } = setup()
  s.dispatch('owner', approve)
  const alt = { ...cart, fees: cart.fees + 1 }
  assert.equal(compareCart({ ...d, cart: alt }).status, 'stop_and_requote')
  assert.equal(s.consume(alt).matched, false)
  assert.equal(s.consume(cart).matched, false)
})
test('one matching handoff only', () => {
  const { s, approve, cart } = setup()
  s.dispatch('owner', approve)
  assert.deepEqual(s.consume(cart), { matched: true, may_pay: false })
  assert.equal(s.consume(cart).matched, false)
})
test('revocation and expiry', () => {
  for (const revoke of [true, false]) {
    const { s, approve, cart } = setup()
    s.dispatch('owner', approve)
    if (revoke) s.dispatch('owner', { type: 'revoke', revision: 2, key: 'stop' })
    assert.equal(s.consume(cart, revoke ? Date.now() : cart.expires).matched, false)
  }
})
test('MCP initialization, discovery, tool result and refusal', () => {
  const input = [
    'initialize',
    'notifications/initialized',
    'tools/list',
    'tools/call',
    'tools/call',
  ]
    .map((method, id) =>
      JSON.stringify({
        jsonrpc: '2.0',
        id: id === 1 ? undefined : id,
        method,
        params: { name: id === 3 ? 'demo_shop' : 'pay' },
      }),
    )
    .join('\n')
  const out = spawnSync(process.execPath, [cli, 'mcp'], { input, encoding: 'utf8' })
  assert.equal(out.status, 0)
  const r = out.stdout
    .trim()
    .split('\n')
    .map((x) => JSON.parse(x).result)
  assert.equal(r[1].tools.length, 4)
  assert.equal(r[2].structuredContent.recommendation.total, 5380)
  assert.ok(r[3].isError)
})
test('JSON CLI uses arbitrary input', () => {
  const d = demo()
  d.quotes[0].store = 'Another store'
  const out = spawnSync(process.execPath, [cli, 'plan_my_shop'], {
    input: JSON.stringify(d),
    encoding: 'utf8',
  })
  assert.equal(JSON.parse(out.stdout).recommendation.store, 'Another store')
})
