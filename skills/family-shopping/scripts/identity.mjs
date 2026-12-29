import { createPublicKey, verify } from 'node:crypto'
import { auditedHousehold } from './core.mjs'
const deny = () => {
  throw Error('identity_denied')
}
const str = (x) => typeof x === 'string' && x.length > 0 && x.length <= 512
export function identityHousehold(
  policy,
  { issuer, audience, keys, roles, grant, journal, confirmOwner, onDenied },
) {
  if (
    !str(issuer) ||
    !issuer.startsWith('https://') ||
    !str(audience) ||
    typeof grant !== 'function' ||
    typeof onDenied !== 'function'
  )
    deny()
  function pins(set) {
    if (!set || !Object.keys(set).length) deny()
    return new Map(
      Object.entries(set).map(([id, key]) => {
        const k = createPublicKey(key)
        if (k.asymmetricKeyType !== 'rsa' || k.asymmetricKeyDetails.modulusLength < 2048) deny()
        return [id, k]
      }),
    )
  }
  let pinned = pins(keys)
  const members = structuredClone(roles)
  const room = auditedHousehold(policy, members, journal)
  const household = policy.household
  function auth(token, scope, now) {
    if (typeof token !== 'string' || token.length > 16384 || !Number.isSafeInteger(now)) deny()
    const a = token.split('.')
    if (a.length !== 3 || a.some((x) => !/^[A-Za-z0-9_-]+$/.test(x))) deny()
    let h, p
    try {
      h = JSON.parse(Buffer.from(a[0], 'base64url'))
      p = JSON.parse(Buffer.from(a[1], 'base64url'))
    } catch {
      deny()
    }
    if (
      !h ||
      !p ||
      h.alg !== 'RS256' ||
      h.crit !== undefined ||
      !pinned.has(h.kid) ||
      !verify(
        'RSA-SHA256',
        Buffer.from(a.slice(0, 2).join('.')),
        pinned.get(h.kid),
        Buffer.from(a[2], 'base64url'),
      )
    )
      deny()
    const t = Math.floor(now / 1000)
    if (
      p.iss !== issuer ||
      !(p.aud === audience || (Array.isArray(p.aud) && p.aud.includes(audience))) ||
      !str(p.sub) ||
      !Number.isSafeInteger(p.exp) ||
      p.exp <= t ||
      !Number.isSafeInteger(p.iat) ||
      p.iat > t ||
      p.exp - p.iat > 3600 ||
      (p.nbf !== undefined && (!Number.isSafeInteger(p.nbf) || p.nbf > t)) ||
      typeof p.scope !== 'string' ||
      !p.scope.split(' ').includes(scope) ||
      !Object.hasOwn(members, p.sub)
    )
      deny()
    const client = p.azp ?? p.client_id
    if (!str(client) || [p.azp, p.client_id].some((x) => x !== undefined && x !== client)) deny()
    const g = grant(p.sub, client)
    if (
      !g ||
      g.clientId !== client ||
      !str(g.id) ||
      g.household !== household ||
      g.revoked !== false ||
      g.role !== members[p.sub] ||
      !['owner', 'contributor'].includes(g.role) ||
      !Number.isSafeInteger(g.expires) ||
      g.expires <= now ||
      !Array.isArray(g.scopes) ||
      !g.scopes.includes(scope)
    )
      deny()
    const owner = g.role === 'owner'
    if (owner && g.kind !== 'human') deny()
    return { subject: p.sub, client, grantId: g.id, owner }
  }
  const scopes = new Map([
    ['request', 'basket:request'],
    ['resolve', 'basket:resolve'],
    ['approve', 'basket:approve'],
    ['revoke', 'basket:revoke'],
  ])
  let approvedBy = null,
    locked = false,
    busy = false
  function guard(operation, now, check, run) {
    if (locked) throw Error('journal_unavailable')
    if (busy) throw Error('journal_busy')
    busy = true
    try {
      let actor
      try {
        actor = check()
      } catch {
        try {
          const ack = onDenied(
            Object.freeze({
              operation,
              at: Number.isSafeInteger(now) ? now : null,
              outcome: 'denied',
              reason: 'identity_denied',
              may_pay: false,
            }),
          )
          if (ack instanceof Promise) ack.catch(() => {})
          if (ack !== true) throw Error()
        } catch {
          locked = true
          throw Error('journal_unavailable')
        }
        deny()
      }
      return run(actor)
    } finally {
      busy = false
    }
  }
  return {
    // Trusted host control only. Replace the whole validated set atomically.
    rotateKeys(next) {
      if (busy) throw Error('journal_busy')
      pinned = pins(next)
    },
    read(token, now = Date.now()) {
      return guard(
        'read',
        now,
        () => auth(token, 'basket:read', now),
        () => room.read(),
      )
    },
    dispatch(token, action, now = Date.now()) {
      const op = scopes.has(action?.type) ? action.type : 'unknown'
      return guard(
        op,
        now,
        () => {
          if (!scopes.has(op)) deny()
          const actor = auth(token, scopes.get(op), now)
          if (op === 'approve' && actor.owner) {
            // A token alone never establishes consent. Consult the host's trusted UI.
            if (typeof confirmOwner !== 'function') deny()
            const ok = confirmOwner(structuredClone({ ...actor, household, action }))
            if (ok instanceof Promise) ok.catch(() => {})
            if (ok !== true) deny()
          }
          return actor
        },
        (actor) => {
          const result = room.dispatch(actor.subject, action, now)
          if (!result.replayed) approvedBy = op === 'approve' ? actor : null
          return result
        },
      )
    },
    // Simulated one-shot comparison only. No merchant or payment capability.
    reviewHandoff(token, cart, now = Date.now()) {
      return guard(
        'reviewHandoff',
        now,
        () => {
          const actor = auth(token, 'basket:approve', now)
          if (
            !actor.owner ||
            actor.subject !== approvedBy?.subject ||
            actor.client !== approvedBy.client ||
            actor.grantId !== approvedBy.grantId
          )
            deny()
          return actor
        },
        () => {
          approvedBy = null
          return room.consume(cart, now)
        },
      )
    },
  }
}
