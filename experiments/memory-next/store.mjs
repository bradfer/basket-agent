// MEM-02 prototype: opt-in local profile + stock store. Synthetic/lab only.
// Household identity, actor authority, grants and deletion generations live
// OUTSIDE the exportable pack (constructor + local authority file). Imported
// bytes can never grant authority, approval, tolerance or payment.
import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync, rmSync } from 'node:fs'
import { join } from 'node:path'
import { staplesProfile, STOCK_FRESHNESS_MS } from '../../skills/family-shopping/scripts/core.mjs'

export const PACK_SCHEMA = 'basket.pack.next.1'
export const SCOPES = Object.freeze(['profile', 'stock'])
const text = (x) => typeof x === 'string' && x.trim().length > 0 && x.length <= 180
const int = (x) => Number.isSafeInteger(x)
const need = (ok, code) => {
  if (!ok) throw Error(code)
}
const FORBIDDEN =
  /^(grant|grants|authority|actor|role|approval|approved|tolerance|tolerances|may_pay|payment|card|cvv|cvc|iban|wallet|token|secret|password|credential|credentials|address|image|child|children|allergy|allergies|policy)$/i

function rejectForbidden(value, path = '') {
  if (!value || typeof value !== 'object') return
  for (const [k, v] of Object.entries(value)) {
    // may_pay is allowed only as the envelope's literal false, checked by caller.
    if (FORBIDDEN.test(k) && !(path === '' && k === 'may_pay'))
      throw Error(`injected_authority:${k}`)
    rejectForbidden(v, path ? `${path}.${k}` : k)
  }
}
function exactKeys(obj, allowed, code = 'unknown_field') {
  need(obj && typeof obj === 'object' && !Array.isArray(obj), code)
  for (const k of Object.keys(obj)) need(allowed.includes(k), `${code}:${k}`)
}

export function validateProfileValue(value) {
  exactKeys(value, ['staples', 'neverBuy'])
  rejectForbidden(value)
  need(Array.isArray(value.staples) && Array.isArray(value.neverBuy ?? []), 'invalid_profile')
  // Reuse core validator/normaliser; consent here means owner-confirmed
  // content, persistence consent is the separate scope grant.
  const p = staplesProfile({
    consent: true,
    staples: value.staples,
    neverBuy: value.neverBuy ?? [],
  })
  return { staples: p.staples.map((s) => ({ ...s })), neverBuy: [...p.neverBuy] }
}

const OBS_FIELDS = [
  'itemId',
  'pack',
  'qty',
  'qtyBasis',
  'source',
  'location',
  'confidence',
  'observedAt',
  'recordedAt',
  'expiresAt',
  'confirmation',
]
export function validateObservations(value, now) {
  exactKeys(value, ['observations'])
  rejectForbidden(value)
  need(Array.isArray(value.observations) && value.observations.length <= 200, 'invalid_stock')
  const out = value.observations.map((o) => {
    exactKeys(o, OBS_FIELDS, 'unknown_observation_field')
    need(text(o.itemId) && text(o.pack), 'invalid_observation')
    need(int(o.qty) && o.qty >= 0 && o.qty <= 999, 'invalid_observation_qty')
    need(['counted', 'estimated', 'vague'].includes(o.qtyBasis), 'invalid_qty_basis')
    need(['note', 'photo', 'voice', 'manual'].includes(o.source), 'invalid_source')
    need(['fridge', 'freezer', 'pantry', 'other'].includes(o.location), 'invalid_location')
    need(['high', 'medium', 'low'].includes(o.confidence), 'invalid_confidence')
    need(['candidate', 'confirmed', 'unsure'].includes(o.confirmation), 'invalid_confirmation')
    for (const t of ['observedAt', 'recordedAt', 'expiresAt'])
      need(int(o[t]) && o[t] > 0, `invalid_time:${t}`)
    need(o.observedAt <= now && o.recordedAt <= now, 'future_timestamp')
    need(o.recordedAt >= o.observedAt, 'recorded_before_observed')
    need(o.expiresAt > o.observedAt, 'expiry_before_observed')
    return { ...o }
  })
  return { observations: out }
}

function validatePack(pack, household, now) {
  exactKeys(
    pack,
    ['schema', 'household', 'revision', 'may_pay', 'records'],
    'unknown_envelope_field',
  )
  rejectForbidden(pack)
  need(pack.schema === PACK_SCHEMA, 'malformed_version')
  need(pack.household === household, 'wrong_household')
  need(pack.may_pay === false, 'may_pay_must_be_false')
  need(int(pack.revision) && pack.revision >= 0, 'invalid_revision')
  exactKeys(pack.records, [...SCOPES], 'unknown_scope')
  const records = {}
  for (const [scope, row] of Object.entries(pack.records)) {
    exactKeys(row, ['generation', 'recordedAt', 'value'], 'unknown_record_field')
    need(int(row.generation) && row.generation >= 0, 'invalid_generation')
    need(int(row.recordedAt) && row.recordedAt > 0 && row.recordedAt <= now, 'future_timestamp')
    records[scope] = {
      generation: row.generation,
      recordedAt: row.recordedAt,
      value:
        scope === 'profile'
          ? validateProfileValue(row.value)
          : validateObservations(row.value, now),
    }
  }
  return { schema: PACK_SCHEMA, household, revision: pack.revision, may_pay: false, records }
}

const reasonFor = (scope, value) =>
  scope === 'profile'
    ? `Remember ${value.staples.length} usual(s)` +
      (value.neverBuy.length ? ` and ${value.neverBuy.length} exclusion(s)` : '') +
      ' because the owner confirmed them. Nothing is inferred.'
    : `Remember ${value.observations.length} stock observation(s) with source, ` +
      'observed time and expiry because the owner chose to save stock. ' +
      'Stale or disputed observations can only prompt a check.'

// Shared core. `persist(pack, authority)` is null for session mode.
function createStore({
  household,
  actorRole = 'owner',
  now = () => Date.now(),
  initialPack = null,
  initialAuthority = null,
  persist = null,
  unreadable = null,
}) {
  need(text(household), 'invalid_household')
  need(['owner', 'contributor'].includes(actorRole), 'invalid_actor')
  let pack = initialPack ?? {
    schema: PACK_SCHEMA,
    household,
    revision: 0,
    may_pay: false,
    records: {},
  }
  let authority = initialAuthority ?? { grants: [], generations: { profile: 0, stock: 0 } }
  let lastRevision = pack.revision
  const grants = () => new Set(authority.grants)
  const ownerOnly = () => need(actorRole === 'owner', 'unauthorised_mutation')
  const scopeOk = (s) => need(SCOPES.includes(s), `unknown_scope:${s}`)
  const usable = () => need(!unreadable, `unreadable_pack:${unreadable}`)

  function commit(nextPack = pack, nextAuthority = authority) {
    usable()
    const checked = validatePack(structuredClone(nextPack), household, now())
    if (persist) persist(checked, structuredClone(nextAuthority), lastRevision)
    pack = checked
    authority = structuredClone(nextAuthority)
    lastRevision = pack.revision
  }
  const bump = (p) => ({ ...p, revision: p.revision + 1 })

  return {
    status() {
      return {
        household,
        mode: persist ? 'local' : 'session-only',
        state: unreadable ? 'unreadable' : 'ready',
        ...(unreadable ? { error: unreadable } : {}),
        revision: unreadable ? null : pack.revision,
        may_pay: false,
        scopes: Object.fromEntries(
          SCOPES.map((s) => [
            s,
            {
              granted: grants().has(s),
              present: !unreadable && Boolean(pack.records[s]),
              generation: authority.generations[s] ?? 0,
              usable: !unreadable && grants().has(s) && Boolean(pack.records[s]),
            },
          ]),
        ),
      }
    },
    grant(scope) {
      ownerOnly()
      scopeOk(scope)
      usable()
      if (grants().has(scope)) return this.status()
      commit(bump(structuredClone(pack)), {
        ...authority,
        grants: [...authority.grants, scope],
      })
      return {
        granted: scope,
        reason: `Owner granted ${scope} saving. ` + 'No other scope is saved.',
        may_pay: false,
      }
    },
    revoke(scope) {
      ownerOnly()
      scopeOk(scope)
      usable()
      // Revocation stops writes AND use; data stays until forget/regrant.
      commit(bump(structuredClone(pack)), {
        ...authority,
        grants: authority.grants.filter((s) => s !== scope),
      })
      return {
        revoked: scope,
        reason:
          `${scope} will not be saved or used ` +
          'until the owner grants it again. Forget deletes it.',
        may_pay: false,
      }
    },
    read(scope) {
      scopeOk(scope)
      usable()
      need(grants().has(scope), `scope_not_granted:${scope}`)
      return structuredClone(pack.records[scope]?.value)
    },
    write(scope, value, { expectedRevision } = {}) {
      ownerOnly()
      scopeOk(scope)
      usable()
      need(grants().has(scope), `scope_not_granted:${scope}`)
      if (expectedRevision !== undefined) need(expectedRevision === pack.revision, 'stale_revision')
      const checked =
        scope === 'profile' ? validateProfileValue(value) : validateObservations(value, now())
      const next = bump(structuredClone(pack))
      next.records[scope] = {
        generation: authority.generations[scope] ?? 0,
        recordedAt: now(),
        value: checked,
      }
      commit(next)
      return {
        written: scope,
        revision: pack.revision,
        reason: reasonFor(scope, checked),
        may_pay: false,
      }
    },
    forget(scope) {
      ownerOnly()
      scopeOk(scope)
      usable()
      const next = bump(structuredClone(pack))
      delete next.records[scope]
      const nextAuthority = {
        grants: authority.grants.filter((s) => s !== scope),
        generations: { ...authority.generations, [scope]: (authority.generations[scope] ?? 0) + 1 },
      }
      commit(next, nextAuthority)
      return {
        forgotten: scope,
        generation: nextAuthority.generations[scope],
        reason:
          `${scope} records removed from this device and older ` +
          'exports of that scope are blocked here. Detached copies elsewhere ' +
          'cannot be recalled.',
        may_pay: false,
      }
    },
    export() {
      usable()
      const records = {}
      for (const s of SCOPES) if (grants().has(s) && pack.records[s]) records[s] = pack.records[s]
      // Deletion marker / grants / authority deliberately excluded.
      return JSON.stringify({
        schema: PACK_SCHEMA,
        household,
        revision: pack.revision,
        may_pay: false,
        records,
      })
    },
    import(bytes) {
      ownerOnly()
      usable()
      let parsed
      try {
        parsed = JSON.parse(bytes)
      } catch {
        throw Error('malformed_import')
      }
      const incoming = validatePack(parsed, household, now())
      for (const [scope, row] of Object.entries(incoming.records)) {
        need(grants().has(scope), `scope_not_granted:${scope}`)
        need(row.generation >= (authority.generations[scope] ?? 0), `forgotten_generation:${scope}`)
        need(!pack.records[scope], `import_conflict:${scope}`)
      }
      if (Object.keys(pack.records).length && incoming.revision < pack.revision)
        throw Error('stale_revision')
      const next = bump(structuredClone(pack))
      Object.assign(next.records, structuredClone(incoming.records))
      commit(next)
      return {
        imported: Object.keys(incoming.records),
        revision: pack.revision,
        reason:
          'Imported records keep original provenance and expiry. ' +
          'No grant, approval or authority was imported.',
        may_pay: false,
      }
    },
    // Test/lab introspection of revision only; no authority export.
    _revision: () => pack.revision,
  }
}

export function createSessionStore(opts = {}) {
  return createStore({ ...opts, persist: null })
}

export function createLocalStore({
  dir,
  household,
  actorRole = 'owner',
  now = () => Date.now(),
  failBeforeRename = false,
} = {}) {
  need(text(dir), 'invalid_dir')
  const packFile = join(dir, 'pack.json')
  const authorityFile = join(dir, 'authority.json') // outside export
  let initialPack = null,
    initialAuthority = null,
    unreadable = null
  try {
    if (existsSync(authorityFile)) {
      const a = JSON.parse(readFileSync(authorityFile, 'utf8'))
      exactKeys(a, ['grants', 'generations'], 'corrupt_authority')
      need(
        Array.isArray(a.grants) && a.grants.every((s) => SCOPES.includes(s)),
        'corrupt_authority',
      )
      exactKeys(a.generations, [...SCOPES], 'corrupt_authority')
      for (const s of SCOPES)
        need(int(a.generations[s] ?? 0) && (a.generations[s] ?? 0) >= 0, 'corrupt_authority')
      initialAuthority = {
        grants: [...a.grants],
        generations: { profile: a.generations.profile ?? 0, stock: a.generations.stock ?? 0 },
      }
    }
    if (existsSync(packFile)) {
      const raw = JSON.parse(readFileSync(packFile, 'utf8'))
      initialPack = validatePack(raw, household, now())
      // A pack record older than the deletion floor must not resurrect.
      for (const [scope, row] of Object.entries(initialPack.records))
        need(
          row.generation >= (initialAuthority?.generations[scope] ?? 0),
          `forgotten_generation:${scope}`,
        )
    }
  } catch (e) {
    unreadable = e.message
    initialPack = null
  }

  const atomicWrite = (file, data) => {
    mkdirSync(dir, { recursive: true, mode: 0o700 })
    const tmp = `${file}.tmp-${process.pid}`
    writeFileSync(tmp, data, { mode: 0o600 })
    if (failBeforeRename) {
      rmSync(tmp, { force: true })
      throw Error('interrupted_write')
    }
    renameSync(tmp, file)
  }
  const persist = (pack, authority, lastRevision) => {
    // Stale-revision detection against disk (concurrent writer).
    if (existsSync(packFile)) {
      let disk
      try {
        disk = JSON.parse(readFileSync(packFile, 'utf8'))
      } catch {
        throw Error('unreadable_pack:corrupt')
      }
      need(disk.revision === lastRevision, 'stale_revision')
    } else if (lastRevision !== 0) throw Error('stale_revision')
    // Validate-before-commit already done by caller; authority first so a
    // forget generation survives even if pack write is interrupted, then pack.
    atomicWrite(authorityFile, JSON.stringify(authority))
    atomicWrite(packFile, JSON.stringify(pack))
  }
  return createStore({
    household,
    actorRole,
    now,
    initialPack,
    initialAuthority,
    persist,
    unreadable,
  })
}

export const freshnessWindowMs = (location) =>
  STOCK_FRESHNESS_MS[location] ?? STOCK_FRESHNESS_MS.other
