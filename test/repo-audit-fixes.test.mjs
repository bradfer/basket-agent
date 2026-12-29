import test from 'node:test'
import assert from 'node:assert/strict'
import { existsSync, readFileSync } from 'node:fs'
import { SHARED_DOCS, renderReference } from '../checks/sync-docs.mjs'
import { proofLine } from '../checks/update-proof.mjs'
import { isStale, isoDate, DAY_MS } from '../skills/family-shopping/scripts/time.mjs'
import * as approval from '../skills/family-shopping/scripts/approval.mjs'

const read = (p) => readFileSync(new URL('../' + p, import.meta.url), 'utf8')

test('shared reference docs are generated from docs/', () => {
  for (const name of SHARED_DOCS) {
    assert.equal(
      read(`skills/family-shopping/references/${name}.md`),
      renderReference(name, read(`docs/${name}.md`)),
    )
  }
})

test('proof counts come from checks/proof.json everywhere', () => {
  const proof = JSON.parse(read('checks/proof.json'))
  assert.ok(read('README.md').includes(proofLine(proof)))
  assert.ok(read('PUBLISHING.md').includes(`${proof.tests.passed}/${proof.tests.total}`))
  const card = JSON.parse(read('capability-card.json'))
  assert.deepEqual(card.proof, proof)
})

test('public exports have type declarations', () => {
  const pkg = JSON.parse(read('package.json'))
  for (const entry of Object.values(pkg.exports)) {
    assert.ok(
      existsSync(new URL('../' + entry.types.replace('./', ''), import.meta.url)),
      entry.types,
    )
  }
  assert.equal(pkg.dependencies, undefined)
})

test('approval split keeps the public surface', () => {
  for (const name of [
    'ownerTolerances',
    'assessApprovalChange',
    'proposeTolerances',
    'acceptToleranceProposal',
    'revokeTolerance',
    'recordToleranceUse',
    'standingToleranceReview',
    'provenanceSlip',
    'decayStockCandidates',
    'adversarialDemo',
  ]) {
    assert.equal(typeof approval[name], 'function', name)
  }
})

test('time helpers', () => {
  assert.equal(isoDate(0), '1970-01-01')
  assert.equal(isStale(0, DAY_MS + 1, DAY_MS), true)
  assert.equal(isStale(0, DAY_MS, DAY_MS), false)
})

test('developer on-ramps exist', () => {
  for (const p of [
    'ARCHITECTURE.md',
    'CONTRIBUTING.md',
    'SECURITY.md',
    'docs/errors.md',
    'docs/adr/README.md',
  ]) {
    assert.ok(read(p).length > 100, p)
  }
})
