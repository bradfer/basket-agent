import test from 'node:test'
import assert from 'node:assert/strict'
import { walletTrial } from '../research/wallet.mjs'
import { demo } from '../skills/family-shopping/scripts/demo.mjs'
import { planShop } from '../skills/family-shopping/scripts/core.mjs'
const at = 1700000000000
const ctx = { agent: 'agent-a', household: 'fixture', revision: 1, purpose: 'plan_my_shop' }
const cart = planShop(demo(at), at).recommendation
const denied = (fn) => assert.throws(fn, /denied/)
const ready = () => {
  const w = walletTrial(at)
  w.agree('owner', cart, at)
  w.approve('payer', cart, at)
  return w
}

test('T17 agent projection is an allowlist and retries disclose nothing extra', () => {
  const w = walletTrial(at)
  const out = w.project(ctx, at)
  assert.deepEqual(out, {
    capability: 'basket.plan_my_shop',
    limit: 7000,
    currency: 'EUR',
    method: 'delivery',
    usual: 'Oak Market',
    simulation: true,
    may_pay: false,
  })
  assert.deepEqual(w.project(ctx, at), out)
  for (const change of [
    { agent: 'agent-b' },
    { household: 'other' },
    { revision: 2 },
    { purpose: 'pay' },
  ]) {
    denied(() => w.project({ ...ctx, ...change }, at))
  }
  denied(() => w.project(ctx, at + 60000))
})
test('T18 comparison is private even from owner, explicit sharing is temporary', () => {
  const w = walletTrial(at)
  for (const actor of ['owner', 'agent-a', 'payer']) denied(() => w.localComparison(actor, at))
  assert.equal(w.localComparison('member', at).suggestion, 'other')
  assert.equal(w.project(ctx, at).selected, undefined)
  denied(() => w.shareChoice('owner', ctx, 'other', at))
  denied(() => w.shareChoice('member', ctx, 'arbitrary', at))
  w.shareChoice('member', ctx, 'usual', at)
  assert.equal(w.project(ctx, at).selected, 'usual')
  denied(() => w.project({ ...ctx, agent: 'agent-b' }, at))
  denied(() => w.project({ ...ctx, revision: 2 }, at))
  w.shareChoice('member', ctx, null, at)
  assert.equal(w.project(ctx, at).selected, undefined)
  w.shareChoice('member', ctx, 'other', at)
  assert.equal(w.project(ctx, at + 10000).selected, undefined)
  assert.doesNotMatch(JSON.stringify(w.history()), /sugars|usual|other|member|private-|agent-a/)
})
test('T19 agreement alone cannot authorise, payer approval is single use', () => {
  const w = walletTrial(at)
  denied(() => w.approve('payer', cart, at))
  denied(() => w.agree('agent-a', cart, at))
  w.agree('owner', cart, at)
  denied(() => w.checkOnce('payer', cart, at))
  for (const actor of ['owner', 'agent-a']) denied(() => w.approve(actor, cart, at))
  w.approve('payer', cart, at)
  denied(() => w.checkOnce('agent-a', cart, at))
  assert.deepEqual(w.checkOnce('payer', cart, at), {
    matched: true,
    simulation: true,
    may_pay: false,
  })
  denied(() => w.checkOnce('payer', cart, at))
  denied(() => w.approve('payer', cart, at))
  assert.doesNotMatch(JSON.stringify(w.history()), /private-|Oak Market|5380/)
})
for (const [field, change] of Object.entries({
  total: (c) => c.total++,
  store: (c) => (c.store = 'other'),
  currency: (c) => (c.currency = 'USD'),
  revision: (c) => c.revision++,
  item: (c) => (c.lines[0].sku = 'same-price-alternative'),
}))
  test('T19 changed ' + field + ' stops the handoff and invalidates the decision', () => {
    const w = ready(),
      changed = structuredClone(cart)
    change(changed)
    denied(() => w.checkOnce('payer', changed, at))
    denied(() => w.checkOnce('payer', cart, at))
  })
test('T17/T19 expiry and withdrawal prevent reuse', () => {
  denied(() => ready().checkOnce('payer', cart, at + 15000))
  for (const person of ['owner', 'payer']) {
    const w = ready()
    w.revoke(person, at)
    denied(() => w.project(ctx, at))
    denied(() => w.checkOnce('payer', cart, at))
  }
})
