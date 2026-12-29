import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { buildCard, renderCard, PROOF } from '../checks/capability-card.mjs'
const read = (name) => readFileSync(new URL('../' + name, import.meta.url), 'utf8')
const json = (name) => JSON.parse(read(name))
const card = json('capability-card.json')

test('capability card is generated, not hand-edited (no drift from sources)', () => {
  assert.equal(read('capability-card.json'), renderCard())
  assert.deepEqual(card, buildCard())
})

test('card identity, version and aliases match package/server/skill manifests', () => {
  const pkg = json('package.json'),
    server = json('server.json')
  assert.equal(card.schema, 'basket.capability-card.v1')
  assert.equal(card.version, pkg.version)
  assert.equal(card.version, server.version)
  assert.equal(card.licence, pkg.license)
  assert.match(
    read('skills/family-shopping/SKILL.md'),
    new RegExp('^license: ' + pkg.license + '$', 'm'),
  )
  assert.deepEqual(card.aliases, {
    github: 'bradfer/basket-agent',
    agensi: 'basket-agent',
    skill: 'family-shopping',
    npm: pkg.name,
    mcp: server.name,
  })
  assert.equal(pkg.mcpName, card.aliases.mcp)
  assert.ok(pkg.description.startsWith(card.headline))
  assert.ok(server.description.startsWith(card.headline))
})

test('card modes match the real surfaces: skill, 4 MCP tools, 11 host modules', () => {
  const capabilities = json('skills/family-shopping/capabilities.json')
  const modules = json('skills/family-shopping/modules.json')
  assert.deepEqual(
    card.modes.map((m) => m.id),
    ['instruction-guided-skill', 'mcp-tools', 'host-modules'],
  )
  const mcp = card.modes[1],
    host = card.modes[2]
  assert.deepEqual(
    mcp.tools,
    capabilities.tools.map((t) => t.name),
  )
  assert.equal(mcp.toolCount, 4)
  assert.equal(host.moduleCount, 11)
  assert.deepEqual(
    host.modules.map((m) => m.id),
    modules.modules.map((m) => m.id),
  )
  assert.deepEqual(host.defaultBundle, modules.defaultBundle)
  assert.match(card.modes[0].enforcement, /no code enforced/)
})

test('card permissions are may_pay=false everywhere, no scopes or side effects', () => {
  const capabilities = json('skills/family-shopping/capabilities.json')
  assert.equal(card.may_pay, false)
  assert.equal(card.permissions.may_pay, false)
  assert.deepEqual(card.permissions.requiredScopes, [])
  assert.deepEqual(card.permissions.sideEffects, [])
  assert.deepEqual(card.permissions.unavailable, capabilities.unavailable)
  for (const tool of capabilities.tools) {
    assert.equal(tool.may_pay, false, tool.name)
    assert.deepEqual(tool.requiredScopes, [], tool.name)
    assert.deepEqual(tool.sideEffects, [], tool.name)
    assert.equal(tool.annotations.readOnlyHint, true, tool.name)
  }
  for (const m of card.modes[2].modules) assert.equal(m.may_pay, false, m.id)
  assert.deepEqual(card.prerequisites.dependencies, [])
  assert.equal(json('package.json').dependencies, undefined)
})

test('card triggers and non-triggers stay aligned with the skill description', () => {
  const desc = read('skills/family-shopping/SKILL.md').match(/^description: (.+)$/m)[1]
  for (const phrase of [
    'weekly family grocery shop',
    'merging two household lists',
    'fridge/pantry stock',
    'duplicates',
    'expires',
    'supplied totals',
    'exact-total owner approval',
  ])
    assert.ok(desc.includes(phrase), phrase)
  for (const phrase of [
    'restaurant booking',
    'nutrition advice',
    'receipt filing',
    'payment/checkout',
    'may_pay=false',
  ])
    assert.ok(desc.includes(phrase), phrase)
  assert.ok(card.nonTriggers.some((t) => /allergen/.test(t) && /no claim/.test(t)))
  assert.ok(card.limits.some((l) => /allergen/i.test(l) && /not a current claim/.test(l)))
  assert.ok(card.limits.some((l) => /No live supermarket prices/.test(l)))
})

test('trust blocks in README and PUBLISHING carry the same dated proof as the card', () => {
  assert.deepEqual(card.proof, PROOF)
  for (const path of ['README.md', 'PUBLISHING.md']) {
    const doc = read(path)
    assert.ok(doc.includes('capability-card.json'), path)
    assert.ok(doc.includes(card.version), path)
    assert.ok(doc.includes(card.licence), path)
    assert.ok(doc.includes(`${PROOF.tests.passed}/${PROOF.tests.total}`), path + ' test count')
    assert.ok(doc.includes(PROOF.asOf), path + ' proof date')
    assert.ok(doc.includes('may_pay=false'), path)
    assert.match(doc, /no (runtime )?dependencies/i, path)
  }
})

test('install routes on the card are the documented, verified ones', () => {
  assert.deepEqual(
    card.installRoutes.map((r) => r.id),
    ['skills-cli', 'copy-skill-directory', 'mcp-stdio', 'pinned-github-tarball', 'host-import'],
  )
  assert.match(
    card.installRoutes[0].command,
    /^npx skills add bradfer\/basket-agent --skill family-shopping$/,
  )
  const verify = read('docs/install-verification.md')
  for (const phrase of ['skills@1.12.2', 'DISABLE_TELEMETRY=1', 'demo_shop', 'may_pay=false'])
    assert.ok(verify.includes(phrase), phrase)
  assert.ok(json('package.json').files.includes('capability-card.json'))
})
