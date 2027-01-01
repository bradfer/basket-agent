// Run from the isolated, offline npm installation. No tenant or real identities.
import assert from 'node:assert/strict'
import { generateKeyPairSync, sign } from 'node:crypto'
import { identityHousehold } from '@bradfer/basket-agent/identity'
import { planShop } from '@bradfer/basket-agent'
import { demo } from './node_modules/@bradfer/basket-agent/skills/family-shopping/scripts/demo.mjs'

const now = 1700000000000,
  t = now / 1000
const issuer = 'https://synthetic.invalid/',
  audience = 'basket-test'
const scopes = [
  'basket:read',
  'basket:approve',
  'basket:request',
  'basket:revoke',
  'basket:resolve',
]
const pairs = ['first', 'second'].map((kid) => {
  const { privateKey, publicKey } = generateKeyPairSync('rsa', { modulusLength: 2048 })
  return { kid, privateKey, pem: publicKey.export({ type: 'spki', format: 'pem' }) }
})
const [first, second] = pairs
const encode = (x) => Buffer.from(JSON.stringify(x)).toString('base64url')
function token(overrides = {}, key = first) {
  const claims = {
    iss: issuer,
    aud: audience,
    sub: 'owner',
    azp: 'owner-ui',
    iat: t,
    exp: t + 1800,
    scope: scopes.join(' '),
    ...overrides,
  }
  const body = encode({ alg: 'RS256', kid: key.kid }) + '.' + encode(claims)
  return body + '.' + sign('RSA-SHA256', Buffer.from(body), key.privateKey).toString('base64url')
}
const owner = token(),
  agent = token({ sub: 'bot', azp: 'assistant' })
const { policy, quotes } = demo(now)
const cart = planShop({ policy, quotes }, now).recommendation
const approve = { type: 'approve', key: 'decision-1', revision: 1, cart, quotes }
const denied = (fn) => assert.throws(fn, /identity_denied/)
function setup() {
  const events = [],
    denials = []
  const common = { scopes, household: policy.household, revoked: false, expires: now + 1800000 }
  const grants = {
    owner: { ...common, id: 'grant-one', role: 'owner', kind: 'human', clientId: 'owner-ui' },
    bot: { ...common, id: 'grant-two', role: 'contributor', kind: 'agent', clientId: 'assistant' },
  }
  const host = { confirmed: false, log: true }
  const room = identityHousehold(policy, {
    issuer,
    audience,
    keys: { first: first.pem },
    roles: { owner: 'owner', bot: 'contributor' },
    grant: (subject) => grants[subject],
    confirmOwner: (decision) => {
      assert.equal(decision.subject, 'owner')
      assert.equal(decision.household, policy.household)
      assert.deepEqual(decision.action, approve)
      return host.confirmed
    },
    onDenied: (event) => {
      denials.push(event)
      return host.log
    },
    journal: {
      runId: 'identity-install',
      append: (event) => {
        events.push(event)
        return true
      },
    },
  })
  return { room, events, denials, host, grants }
}
{
  const { room, events, denials, grants, host } = setup()
  for (const bad of [
    { iss: 'https://elsewhere.invalid/' },
    { aud: 'other' },
    { exp: t },
    { nbf: t + 1 },
    { azp: 'assistant' },
    { azp: undefined },
    { client_id: 'different' },
    { scope: 'basket:request' },
    { sub: 'unknown' },
  ]) {
    denied(() => room.read(token(bad), now))
  }
  assert.equal(room.read(token({ azp: undefined, client_id: 'owner-ui' }), now).policy.revision, 1)
  const initial = { ...grants.owner }
  for (const patch of [
    { kind: 'agent' },
    { household: 'other' },
    { revoked: true },
    { expires: now },
    { scopes: [] },
  ]) {
    Object.assign(grants.owner, initial, patch)
    denied(() => room.read(owner, now))
  }
  Object.assign(grants.owner, initial)
  assert.throws(() => room.dispatch(agent, approve, now), /owner_only/)
  denied(() => room.dispatch(owner, approve, now))
  assert.equal(room.read(owner, now).approval, null)
  assert.equal(events.length, 1)
  assert.equal(denials.length, 15)
  assert.deepEqual(Object.keys(denials[0]).sort(), [
    'at',
    'may_pay',
    'operation',
    'outcome',
    'reason',
  ])
  const rotated = token({}, second)
  denied(() => room.read(rotated, now))
  room.rotateKeys({ first: first.pem, second: second.pem })
  for (const jwt of [owner, rotated]) assert.equal(room.read(jwt, now).policy.revision, 1)
  room.rotateKeys({ second: second.pem })
  denied(() => room.read(owner, now))
  assert.equal(room.read(rotated, now).policy.revision, 1)
  host.log = false
  assert.throws(() => room.read(owner, now), /journal_unavailable/)
  assert.throws(() => room.read(rotated, now), /journal_unavailable/)
}
for (const scenario of [
  'same',
  'cent',
  'store',
  'equal-total swap',
  'quantity',
  'expiry',
  'revocation',
  'replacement',
  'late',
  'withdraw',
]) {
  const { room, events, host, grants } = setup()
  host.confirmed = true
  assert.equal(room.dispatch(owner, approve, now).may_pay, false)
  denied(() => room.reviewHandoff(agent, cart, now))
  const actual = structuredClone(cart)
  if (scenario === 'cent') actual.total++
  if (scenario === 'store') actual.store = 'Other'
  if (scenario === 'equal-total swap') actual.lines[0].sku = 'different'
  if (scenario === 'quantity') actual.lines[0].qty++
  if (scenario === 'revocation') grants.owner.revoked = true
  if (scenario === 'replacement') grants.owner.id = 'new-grant'
  if (scenario === 'late')
    room.dispatch(
      agent,
      { type: 'request', revision: 2, key: 'late', item: { id: 'tea', pack: '80 bags', qty: 1 } },
      now,
    )
  if (scenario === 'withdraw')
    room.dispatch(owner, { type: 'revoke', key: 'withdraw', revision: 2 }, now)
  if (['revocation', 'replacement', 'late', 'withdraw'].includes(scenario)) {
    denied(() => room.reviewHandoff(owner, actual, now))
  } else {
    const result = room.reviewHandoff(owner, actual, scenario === 'expiry' ? cart.expires : now)
    assert.deepEqual(result, { matched: scenario === 'same', may_pay: false })
    assert.equal(room.dispatch(owner, approve, now).replayed, true)
    denied(() => room.reviewHandoff(owner, cart, now))
  }
  assert.equal(events.filter((e) => e.outcome === 'matched').length, scenario === 'same' ? 1 : 0)
  assert.ok(events.every((e) => e.may_pay === false))
}
console.log(
  'PASS: installed identity, client binding, key rotation, owner consent, revocation and ten handoff scenarios',
)
