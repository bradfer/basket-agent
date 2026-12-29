import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { measure, target } from '../checks/discovery.mjs'
const read = (name) => readFileSync(new URL('../' + name, import.meta.url), 'utf8')
test('package and registry identity match CLI and skill entry points', () => {
  const pkg = JSON.parse(read('package.json')),
    manifest = JSON.parse(read('server.json'))
  assert.equal(pkg.name, manifest.packages[0].identifier)
  assert.equal(pkg.mcpName, manifest.name)
  assert.equal(pkg.version, manifest.version)
  assert.equal(pkg.version, manifest.packages[0].version)
  assert.equal(pkg.repository.url, 'git+' + manifest.repository.url + '.git')
  assert.equal(manifest.repository.url, 'https://github.com/' + target)
  assert.equal(manifest.packages[0].transport.type, 'stdio')
  assert.match(read(pkg.bin['basket-agent']), /^#!\/usr\/bin\/env node/)
  assert.match(read('skills/family-shopping/SKILL.md'), /^---\nname: family-shopping\n/)
})
test('discovery records misses, truncates at 20 and distinguishes failed searches', () => {
  const rows = Array.from({ length: 20 }, () => ({ full_name: 'example/other' }))
  let i = 0
  const report = measure((q) => {
    assert.ok(q.endsWith(' in:readme is:public'))
    if (++i === 1) return [...rows, { full_name: target }]
    if (i === 2) return [...rows.slice(1), { full_name: target }]
    throw Error('private data')
  })
  assert.equal(report.results.length, 10)
  assert.equal(report.results[0].status, 'miss')
  assert.equal(report.results[1].rank, 20)
  assert.equal(report.results[2].status, 'unavailable')
  assert.ok(!JSON.stringify(report).includes('private data'))
})
