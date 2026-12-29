import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
const read = (p) => readFileSync(new URL('../' + p, import.meta.url), 'utf8')
function check(doc) {
  const version = JSON.parse(read('package.json')).version
  assert.deepEqual(
    [...doc.matchAll(/^Pinned download version: (.+)$/gm)].map((m) => m[1]),
    [version],
  )
  assert.ok(doc.includes('## Ireland pilot · ' + version))
  const refs = [
    ...doc.matchAll(
      /https:\/\/github\.com\/bradfer\/basket-agent\/(tree|archive)\/([a-f0-9]{40})(?:\.tar\.gz)?(?=\s|\))/g,
    ),
  ]
  assert.deepEqual(
    refs.map((m) => m[1]),
    ['tree', 'archive'],
  )
  assert.equal(refs[0][2], refs[1][2])
  assert.ok(doc.includes('/archive/' + refs[1][2] + '.tar.gz'))
}
test('release pin, review link and package version agree before merge', () => {
  const doc = read('README.md')
  check(doc)
  assert.throws(() =>
    check(doc.replace('Pinned download version: ', 'Pinned download version: invalid-')),
  )
  assert.throws(() => check(doc.replace(/\/tree\/[a-f0-9]{40}/, '/tree/main')))
})
