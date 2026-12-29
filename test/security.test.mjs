import test from 'node:test'
import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { demo } from '../skills/family-shopping/scripts/demo.mjs'
import { schemas } from '../skills/family-shopping/scripts/schema.mjs'
import { run } from '../skills/family-shopping/scripts/tools.mjs'
const cli = 'skills/family-shopping/scripts/basket.mjs'
const MAX = 1024 * 1024

test('every nested input schema forbids additional properties', () => {
  const nested = [
    schemas.policy,
    schemas.policy.properties.items.items,
    schemas.policy.properties.items.items.properties.alternatives.items,
    schemas.quotes.items,
    schemas.quotes.items.properties.lines.items,
    schemas.cart,
    schemas.cart.properties.lines.items,
    schemas.requests.items,
  ]
  for (const schema of nested) assert.equal(schema.additionalProperties, false)
})

test('valid input still runs and may_pay stays false', () => {
  const result = run('plan_my_shop', demo())
  assert.equal(result.status, 'owner_review')
  assert.equal(result.may_pay, false)
})

for (const [name, mutate] of Object.entries({
  policy: (d) => (d.policy.payment = { token: 'x' }),
  'policy item': (d) => (d.policy.items[0].cardNumber = 'x'),
  'policy alternative': (d) =>
    (d.policy.items[0].alternatives = [{ sku: 'whole-b', maxUnit: 225, paymentToken: 'x' }]),
  quote: (d) => (d.quotes[0].paymentMethod = 'x'),
  'quote line': (d) => (d.quotes[0].lines[0].cvv = 'x'),
})) {
  test('nested payment field in ' + name + ' is rejected', () => {
    const d = demo()
    mutate(d)
    assert.throws(() => run('plan_my_shop', d), /payment_field_rejected/)
  })
}

test('nested payment fields in cart and request are rejected', () => {
  const d = demo(),
    cart = structuredClone(run('plan_my_shop', demo()).recommendation)
  cart.lines[0].wallet = 'x'
  assert.throws(() => run('review_my_shop', { ...d, cart }), /payment_field_rejected/)
  const cart2 = structuredClone(run('plan_my_shop', demo()).recommendation)
  cart2.may_pay = true
  assert.throws(() => run('review_my_shop', { ...d, cart: cart2 }), /payment_field_rejected/)
  assert.throws(
    () =>
      run('merge_requests', {
        requests: [{ actor: 'a', id: 'milk', requestId: 'r1', qty: 1, pack: '2L', iban: 'x' }],
      }),
    /payment_field_rejected/,
  )
})

test('unknown nested fields and wrong nested types are rejected', () => {
  const d = demo()
  d.policy.items[0].surprise = true
  assert.throws(() => run('plan_my_shop', d), /invalid_input/)
  const d2 = demo()
  d2.quotes[0].lines[0].unit = '225'
  assert.throws(() => run('plan_my_shop', d2), /invalid_input/)
  const d3 = demo()
  delete d3.quotes[0].lines[0].sku
  assert.throws(() => run('plan_my_shop', d3), /invalid_input/)
})

test('oversized MCP line is rejected gracefully and the server continues', () => {
  const input =
    'x'.repeat(MAX + 1) + '\n' + JSON.stringify({ jsonrpc: '2.0', id: 7, method: 'ping' }) + '\n'
  const out = spawnSync(process.execPath, [cli, 'mcp'], {
    input,
    encoding: 'utf8',
    maxBuffer: 4 * 1024 * 1024,
  })
  assert.equal(out.status, 0)
  const replies = out.stdout
    .trim()
    .split('\n')
    .map((x) => JSON.parse(x))
  assert.equal(replies[0].error.message, 'Input too large')
  assert.deepEqual(replies[1], { jsonrpc: '2.0', id: 7, result: {} })
})

test('oversized CLI input is rejected gracefully', () => {
  const out = spawnSync(process.execPath, [cli, 'plan_my_shop'], {
    input: 'x'.repeat(MAX + 1),
    encoding: 'utf8',
    maxBuffer: 4 * 1024 * 1024,
  })
  assert.equal(out.status, 1)
  assert.deepEqual(JSON.parse(out.stdout), { error: 'input_too_large', may_pay: false })
})
