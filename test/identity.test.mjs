import test from 'node:test'
import assert from 'node:assert/strict'
import { generateKeyPairSync, sign } from 'node:crypto'
import { identityHousehold } from '../skills/family-shopping/scripts/identity.mjs'
import { demo } from '../skills/family-shopping/scripts/demo.mjs'
test('signed household access, isolation, scope, expiry, revocation and owner boundary', () => {
  const { privateKey, publicKey } = generateKeyPairSync('rsa', { modulusLength: 2048 })
  const now = Date.now(),
    t = Math.floor(now / 1000),
    issuer = 'https://fixture.invalid/',
    audience = 'basket'
  const { policy } = demo()
  const scopes = ['basket:read', 'basket:request', 'basket:approve']
  const grants = {
    a: {
      household: policy.household,
      role: 'contributor',
      revoked: false,
      expires: now + 60000,
      scopes,
    },
    b: { household: policy.household, role: 'owner', revoked: false, expires: now + 60000, scopes },
  }
  for (const [id, g] of Object.entries(grants))
    Object.assign(g, { id, clientId: 'fixture-app', kind: 'human' })
  const enc = (x) => Buffer.from(JSON.stringify(x)).toString('base64url')
  function token(over = {}) {
    const data =
      enc({ alg: 'RS256', kid: 'k' }) +
      '.' +
      enc({
        iss: issuer,
        aud: audience,
        sub: 'a',
        azp: 'fixture-app',
        iat: t,
        exp: t + 60,
        scope: scopes.join(' '),
        ...over,
      })
    return data + '.' + sign('RSA-SHA256', Buffer.from(data), privateKey).toString('base64url')
  }
  const events = []
  const room = identityHousehold(policy, {
    issuer,
    audience,
    keys: { k: publicKey.export({ type: 'spki', format: 'pem' }) },
    roles: { a: 'contributor', b: 'owner' },
    grant: (s) => grants[s],
    onDenied: () => true,
    journal: {
      runId: 'fixture-identity',
      append: (e) => {
        events.push(e)
        return true
      },
    },
  })
  assert.equal(room.read(token(), now).policy.household, policy.household)
  for (const over of [
    { aud: 'wrong' },
    { iss: 'https://wrong.invalid' },
    { exp: t },
    { sub: 'unknown' },
    { scope: 'basket:request' },
  ])
    assert.throws(() => room.read(token(over), now), /identity_denied/)
  assert.throws(
    () => room.dispatch(token(), { type: 'approve', key: 'x', revision: policy.revision }, now),
    /owner_only/,
  )
  assert.equal(events[0].outcome, 'denied')
  grants.a.household = 'other'
  assert.throws(() => room.read(token(), now), /identity_denied/)
  grants.a.household = policy.household
  grants.a.revoked = true
  assert.throws(() => room.read(token(), now), /identity_denied/)
  assert.equal(room.read(token({ sub: 'b' }), now).policy.household, policy.household)
  assert.equal(room.consume, undefined)
})
