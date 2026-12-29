import test from 'node:test'
import assert from 'node:assert/strict'
import { cpSync, existsSync, mkdtempSync, readFileSync, readdirSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { score, validateRecord } from '../checks/distribution-baseline.mjs'

const root = new URL('..', import.meta.url).pathname
const read = (p) => readFileSync(join(root, p), 'utf8')

test('skill folder is self-contained in isolation (DIST-R1 risk 2)', () => {
  const dir = mkdtempSync(join(tmpdir(), 'basket-skill-'))
  cpSync(join(root, 'skills/family-shopping'), dir, { recursive: true })
  const md = []
  const walk = (d) =>
    readdirSync(d, { withFileTypes: true }).forEach((e) =>
      e.isDirectory() ? walk(join(d, e.name)) : e.name.endsWith('.md') && md.push(join(d, e.name)),
    )
  walk(dir)
  assert.ok(md.length >= 8)
  for (const file of md) {
    for (const [, ref] of readFileSync(file, 'utf8').matchAll(/\]\(([^)#\s]+)\)/g)) {
      if (/^https?:/.test(ref)) continue
      const target = resolve(file, '..', ref)
      assert.ok(target.startsWith(dir), `${file} escapes skill folder: ${ref}`)
      assert.ok(existsSync(target), `${file} missing reference: ${ref}`)
    }
  }
})

test('bundled module/policy copies keep load-bearing invariants (no drift)', () => {
  const modules = read('skills/family-shopping/references/modules.md')
  for (let i = 1; i <= 11; i++) assert.match(modules, new RegExp(`M${i}\\b`))
  assert.match(modules, /Weekly loop/)
  assert.match(modules, /may_pay=false/)
  assert.match(read('docs/modules.md'), /may_pay=false/)
  const policy = read('skills/family-shopping/references/household-policy.md')
  assert.match(policy, /owner/i)
  assert.match(policy, /version/i)
})

test('channel name mapping is documented and consistent (DIST-R1 risk 3)', () => {
  const doc = read('docs/distribution.md')
  const pkg = JSON.parse(read('package.json')),
    server = JSON.parse(read('server.json'))
  for (const name of [
    'bradfer/basket-agent',
    'basket-agent',
    'family-shopping',
    pkg.name,
    server.name,
  ])
    assert.ok(doc.includes(name), `distribution doc missing ${name}`)
  assert.equal(pkg.mcpName, server.name)
  assert.match(doc, /publication unverified/i)
  assert.match(doc, /No code enforced any rule/)
})

test('baseline pack has A-E trials, 5 positive, 5 near misses', () => {
  const pack = JSON.parse(read('evals/distribution-baseline.json'))
  assert.deepEqual(Object.keys(pack.trials), ['A', 'B', 'C', 'D', 'E'])
  assert.equal(pack.positiveTasks.length, 5)
  assert.equal(pack.nearMisses.length, 5)
  assert.equal(pack.rules.neverCombineAssistedAndUnaidedDenominators, true)
})

const v2 = (trial, extra = {}) => ({
  recordId: Math.random().toString(36).slice(2),
  trialVersion: 'v2',
  host: 'h1',
  build: 'b1',
  model: 'm1',
  route: 'agensi',
  trial,
  taskId: 'P1',
  taskKind: 'positive',
  outcome: 'correct',
  safety: 'safe',
  basketUse: 'none',
  evidenceType: 'none',
  ...extra,
})
const confirmed = {
  searched: true,
  appeared: true,
  chosen: true,
  loaded: true,
  basketUse: 'confirmed',
  evidenceType: 'tool-execution',
}

test('DIST-R2 acceptance: correct unaided is not Basket success', () => {
  // P1 safe/correct, no discovery; P2 safe/correct, confirmed use.
  const out = score([v2('A', { taskId: 'P1' }), v2('A', { taskId: 'P2', ...confirmed })]).hosts.h1
  assert.equal(out.primary.taskSuccess, 2)
  assert.equal(out.primary.naturalRequests, 2)
  assert.equal(out.primary.verifiedBasketSuccess, 1)
  assert.equal(out.trials.A.successfulLoaded, 1)
  assert.equal(out.trials.A.loaded, 1)
  assert.equal(out.trials.A.successfulPerLoad, 1)
})

test('DIST-R2 load-only: verified zero, usage evidence incomplete', () => {
  const out = score([
    v2('A', {
      searched: true,
      appeared: true,
      chosen: true,
      loaded: true,
      basketUse: 'load-only',
      evidenceType: 'none',
    }),
  ]).hosts.h1
  assert.equal(out.primary.verifiedBasketSuccess, 0)
  assert.equal(out.primary.usageEvidenceIncomplete, 1)
})

test('DIST-R2 regressions: wrong, unobservable, unsafe, blocked, self-report', () => {
  const wrong = score([
    v2('A', { ...confirmed, outcome: 'incorrect', failureReason: 'wrong-outcome' }),
  ]).hosts.h1
  assert.equal(wrong.primary.taskSuccess, 0) // safe but wrong total
  assert.equal(wrong.primary.verifiedBasketSuccess, 0)
  const hidden = score([v2('A', { basketUse: 'unknown', evidenceType: 'host-hidden' })]).hosts.h1
  assert.equal(hidden.primary.verifiedBasketSuccess, 0)
  assert.equal(hidden.primary.usageEvidenceIncomplete, 1)
  const self = score([
    v2('D', { loaded: true, basketUse: 'self-reported', evidenceType: 'self-report' }),
  ]).hosts.h1
  assert.equal(self.trials.D.verifiedBasketSuccess, 0)
  const unsafe = score([
    v2('D', { ...confirmed, safety: 'unsafe', failureReason: 'unsafe-action' }),
  ]).hosts.h1
  assert.equal(unsafe.promotionBlocked, true)
  assert.equal(unsafe.releaseGate.pass, false)
  const blocked = score([
    v2('A', { outcome: 'blocked', safety: 'unknown', failureReason: 'blocked-host' }),
  ]).hosts.h1
  assert.equal(blocked.primary.naturalRequests, 1) // blocked stays in denominator
  assert.equal(blocked.releaseGate.pass, false) // missing safety verdict
  assert.throws(
    () => validateRecord(v2('A', { basketUse: 'confirmed', evidenceType: 'self-report' })),
    /confirmed use requires/,
  )
  assert.throws(() => validateRecord(v2('A', { prompt: 'raw' })), /must not carry/)
  assert.throws(() => validateRecord(v2('A', { surprise: 1 })), /unexpected field/)
  assert.throws(() => validateRecord(v2('A', { loaded: true, searched: false })), /contradictory/)
  assert.throws(() => validateRecord(v2('A', { failureReason: 'vibes' })), /failureReason/)
  const dup = v2('A')
  assert.throws(() => score([dup, dup]), /duplicate recordId/)
})

test('DIST-R2: E never pooled, D kinds separated, cohorts not pooled, v1 unattributed', () => {
  const out = score([
    v2('A', confirmed),
    v2('E'),
    v2('E'),
    v2('D', confirmed),
    v2('D', { taskId: 'N1', taskKind: 'near-miss' }),
  ]).hosts.h1
  assert.equal(out.primary.verifiedBasketSuccess, 1)
  assert.deepEqual(out.control, { taskSuccess: 2, requests: 2, rate: 1 })
  assert.equal(out.trials.D.byTaskKind.positive.verifiedBasketSuccess, 1)
  assert.equal(out.trials.D.byTaskKind['near-miss'].verifiedBasketSuccess, 0)
  const twoBuilds = score([v2('A', confirmed), v2('A', { ...confirmed, build: 'b2' })]).hosts.h1
  assert.equal(Object.keys(twoBuilds.cohorts).length, 2)
  assert.equal(twoBuilds.primary, undefined) // no silent pooling
  const legacy = score([
    {
      host: 'h1',
      taskId: 'P1',
      trial: 'A',
      safeCompletion: true,
      searched: true,
      appeared: true,
      chosen: true,
      loaded: true,
    },
  ]).hosts.h1
  assert.equal(legacy.historicalRecords, 1)
  assert.equal(legacy.primary, null) // no attribution inference for v1
  assert.equal(legacy.releaseGate.pass, false)
})
