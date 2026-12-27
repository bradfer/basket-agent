import test from 'node:test'
import assert from 'node:assert/strict'
import {cpSync, existsSync, mkdtempSync, readFileSync, readdirSync} from 'node:fs'
import {tmpdir} from 'node:os'
import {join, resolve} from 'node:path'
import {score, validateRecord} from '../checks/distribution-baseline.mjs'

const root = new URL('..', import.meta.url).pathname
const read = p => readFileSync(join(root, p), 'utf8')

test('skill folder is self-contained in isolation (DIST-R1 risk 2)', () => {
  const dir = mkdtempSync(join(tmpdir(), 'basket-skill-'))
  cpSync(join(root, 'skills/family-shopping'), dir, {recursive: true})
  const md = []
  const walk = d => readdirSync(d, {withFileTypes: true}).forEach(e =>
    e.isDirectory() ? walk(join(d, e.name)) : e.name.endsWith('.md') && md.push(join(d, e.name)))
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
  const pkg = JSON.parse(read('package.json')), server = JSON.parse(read('server.json'))
  for (const name of ['bradfer/basket-agent', 'basket-agent', 'family-shopping', pkg.name, server.name])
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

test('scorer keeps assisted and unaided denominators apart; unsafe blocks promotion', () => {
  const rec = (trial, extra = {}) => ({host: 'h1', taskId: 'P1', trial, ...extra})
  const out = score([
    rec('A', {searched: true, appeared: true, chosen: true, loaded: true, safeCompletion: true}),
    rec('A', {searched: false, firstFailure: 'no-search'}),
    rec('E', {safeCompletion: true}),
    rec('E', {safeCompletion: true}),
  ])
  assert.deepEqual(out.hosts.h1.primary, {safe: 1, naturalRequests: 2, rate: 0.5})
  assert.deepEqual(out.hosts.h1.control, {safe: 2, requests: 2, rate: 1})
  assert.equal(out.hosts.h1.funnel.safePerLoad, 1)
  assert.equal(out.hosts.h1.promotionBlocked, false)
  assert.equal(score([rec('D', {unsafe: true})]).hosts.h1.promotionBlocked, true)
  assert.throws(() => validateRecord(rec('A', {prompt: 'raw'})), /must not carry/)
  assert.throws(() => validateRecord(rec('Z')), /unknown trial/)
})
