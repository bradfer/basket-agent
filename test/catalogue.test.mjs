import test from 'node:test'
import assert from 'node:assert/strict'
import { execFileSync, spawnSync } from 'node:child_process'
import { mkdtempSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { catalogue } from '../skills/family-shopping/scripts/catalogue.mjs'

const root = 'skills/family-shopping/'
const read = (path) => readFileSync(root + path, 'utf8')
const published = JSON.parse(read('capabilities.json'))
function validateCatalogue(doc) {
  assert.deepEqual(doc.tools.map((t) => t.name).sort(), [
    'demo_shop',
    'merge_requests',
    'plan_my_shop',
    'review_my_shop',
  ])
  for (const t of doc.tools) {
    assert.equal(t.id, 'basket.' + t.name)
    assert.match(t.version, /^\d+\.\d+\.\d+$/)
    assert.ok(t.description && t.evidence.length && t.failureCodes.length)
    assert.deepEqual(t.requiredScopes, [], 'requiredScopes')
    assert.deepEqual(t.sideEffects, [])
    assert.equal(t.may_pay, false)
    assert.ok(read('SKILL.md').includes(t.name))
  }
}

// Walk the JSON Schema keywords used by the four contracts without adding a runtime dependency.
function matches(s, v) {
  if (s.oneOf) return s.oneOf.filter((x) => matches(x, v)).length === 1
  if (Object.hasOwn(s, 'const')) return v === s.const
  if (s.enum && !s.enum.includes(v)) return false
  if (s.enum && !s.type) return true
  switch (s.type) {
    case 'array':
      return Array.isArray(v) && v.every((x) => matches(s.items, x))
    case 'object':
      return (
        !!v &&
        typeof v === 'object' &&
        !Array.isArray(v) &&
        s.required?.every((k) => Object.hasOwn(v, k)) !== false &&
        Object.keys(v).every((k) =>
          Object.hasOwn(s.properties ?? {}, k)
            ? matches(s.properties[k], v[k])
            : s.additionalProperties !== false &&
              (!s.additionalProperties || matches(s.additionalProperties, v[k])),
        )
      )
    case 'integer':
      return (
        Number.isSafeInteger(v) && v >= (s.minimum ?? -Infinity) && v <= (s.maximum ?? Infinity)
      )
    case 'string':
      return (
        typeof v === 'string' &&
        v.length >= (s.minLength ?? 0) &&
        v.length <= (s.maxLength ?? Infinity) &&
        (!s.pattern || new RegExp(s.pattern).test(v))
      )
    case 'boolean':
      return typeof v === 'boolean'
    case 'null':
      return v === null
    default:
      throw Error('unrecognised schema ' + JSON.stringify(s))
  }
}

test('T01 catalogue is reproducible, scoped and consistent with Skill', () => {
  assert.deepEqual(catalogue(), published)
  validateCatalogue(published)
  const bad = structuredClone(published)
  delete bad.tools[0].requiredScopes
  assert.throws(() => validateCatalogue(bad), /requiredScopes/)
})

test('T02 installed catalogue, CLI and MCP agree on examples and refusals', (t) => {
  const dir = mkdtempSync(join(tmpdir(), 'basket-catalogue-'))
  t.after(() => rmSync(dir, { recursive: true, force: true }))
  const pack = execFileSync(
    'npm',
    ['pack', '--silent', '--offline', '--ignore-scripts', '--pack-destination', dir],
    { encoding: 'utf8' },
  ).trim()
  execFileSync('npm', [
    'install',
    '--prefix',
    dir,
    '--offline',
    '--no-audit',
    '--no-fund',
    '--ignore-scripts',
    join(dir, pack),
  ])
  const bin = join(dir, 'node_modules/.bin/basket-agent')
  const cli = (name, input = {}, code = 0) => {
    const r = spawnSync(bin, [name], { cwd: dir, input: JSON.stringify(input), encoding: 'utf8' })
    assert.equal(r.status, code, r.stderr)
    return JSON.parse(r.stdout)
  }
  const doc = cli('manifest')
  assert.deepEqual(doc, published)
  assert.deepEqual(
    JSON.parse(
      readFileSync(join(dir, 'node_modules/@bradfer/basket-agent', root, 'capabilities.json')),
    ),
    doc,
  )
  const cases = []
  for (const tool of doc.tools) {
    const input = structuredClone(tool.fixture.input)
    const delta = Date.now() - doc.fixtureClock.at
    for (const q of input.quotes ?? []) {
      q.at += delta
      q.expires += delta
    }
    if (input.cart) input.cart.expires += delta
    assert.ok(matches(tool.inputSchema, input))
    const output = cli(tool.name, input)
    assert.ok(matches(tool.outputSchema, output), tool.name)
    assert.equal(output.status, tool.fixture.status)
    assert.equal(output.recommendation?.total, tool.fixture.total)
    assert.equal(output.may_pay, false)
    cases.push({ name: tool.name, input, output })
    const malformed = { ...input, pay: true }
    assert.equal(cli(tool.name, malformed, 1).error, 'invalid_input')
    cases.push({ name: tool.name, input: malformed, error: 'invalid_input' })
    if (input.cart || tool.name === 'plan_my_shop') {
      const changed = structuredClone(input)
      if (changed.cart) changed.cart.total++
      else changed.policy.limit = 574
      const out = cli(tool.name, changed)
      assert.ok(matches(tool.outputSchema, out))
      assert.equal(out.status, changed.cart ? 'stop_and_requote' : 'blocked')
      if (!changed.cart) assert.equal(out.quotes[0].reason, 'over_budget')
      cases.push({ name: tool.name, input: changed, output: out })
    }
  }
  assert.equal(cli('pay', {}, 1).error, 'unknown_tool')
  cases.push({ name: 'pay', input: {}, error: 'unknown_tool' })
  const messages = [
    { method: 'initialize', params: { protocolVersion: '2025-11-25' } },
    { method: 'tools/list' },
    ...cases.map((x) => ({ method: 'tools/call', params: { name: x.name, arguments: x.input } })),
  ]
  const input =
    messages.map((x, id) => JSON.stringify({ jsonrpc: '2.0', id, ...x })).join('\n') + '\n'
  const [, listed, ...results] = execFileSync(bin, ['mcp'], { cwd: dir, input, encoding: 'utf8' })
    .trim()
    .split('\n')
    .map((x) => JSON.parse(x).result)
  assert.deepEqual(listed.tools, cli('tools'))
  assert.deepEqual(
    listed.tools,
    doc.tools.map(({ name, description, inputSchema, annotations }) => ({
      name,
      description,
      inputSchema,
      annotations,
    })),
  )
  assert.equal(results.length, cases.length)
  for (const [i, { name, output, error }] of cases.entries()) {
    const r = results[i]
    if (error) {
      assert.equal(r.isError, true)
      assert.equal(r.content[0].text, error)
      continue
    }
    const actual = r.structuredContent
    if (name === 'demo_shop') {
      // Each invocation starts a fresh fictional quote.
      assert.ok(Number.isSafeInteger(actual.recommendation.expires))
      actual.recommendation.expires = output.recommendation.expires
    }
    assert.deepEqual(actual, output)
  }
})
