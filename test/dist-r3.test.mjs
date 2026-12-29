import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import {
  validateRegistry,
  validateCombination,
  comparisonPermitted,
  RIGHTS_QUESTIONS,
} from '../checks/grocer-combinations.mjs'
import { score, gradeRecord, toleranceCents } from '../checks/dist-r3-scorer.mjs'

const registry = JSON.parse(
  readFileSync(new URL('../evals/grocer-combinations.json', import.meta.url), 'utf8'),
)
const fixture = readFileSync(new URL('../evals/dist-r3-fixture.jsonl', import.meta.url), 'utf8')
  .trim()
  .split('\n')
  .map((l) => JSON.parse(l))

test('seeded registry validates; Irish grocers unverified and claim nothing', () => {
  validateRegistry(registry)
  const irish = registry.entries.filter((e) => e.country === 'IE' && e.channel === 'browser')
  assert.equal(irish.length, 3)
  for (const e of irish) {
    assert.equal(e.status, 'unverified')
    assert.deepEqual(e.capabilities, [])
  }
  // No seeded source may be compared side by side today.
  assert.deepEqual(registry.entries.filter(comparisonPermitted), [])
})

test('unverified combination cannot claim capabilities; duplicate tuple rejected', () => {
  const base = structuredClone(registry.entries.find((e) => e.id === 'tesco-ie-browser'))
  assert.throws(
    () => validateCombination({ ...base, capabilities: ['live prices'] }),
    /cannot claim/,
  )
  const dup = structuredClone(registry)
  dup.entries.push({ ...structuredClone(base), id: 'tesco-again' })
  assert.throws(() => validateRegistry(dup), /duplicate combination/)
  for (const q of RIGHTS_QUESTIONS) {
    const broken = structuredClone(base)
    delete broken.rights[q]
    assert.throws(() => validateCombination(broken), new RegExp(`rights\\.${q}`))
  }
})

test('comparison permitted only when compare and display explicitly allowed', () => {
  const e = structuredClone(registry.entries[0])
  e.rights = { ...e.rights, compare: 'allowed', displaySideBySide: 'allowed' }
  assert.equal(comparisonPermitted(e), true)
  e.rights.displaySideBySide = 'unknown'
  assert.equal(comparisonPermitted(e), false)
})

test('scorer: fixture splits kinds, false completeness auto-fails, reversal counts', () => {
  const s = score(fixture)
  assert.equal(s.pooledWithDistributionBaseline, false)
  assert.equal(s.byKind.unbranded.completeUsableQuotes, 1)
  assert.equal(s.byKind.named.autoFailures, 1)
  assert.equal(s.byKind.named.reversalsCounted, 1)
  assert.equal(s.byKind.irrelevant.included, 0)
})

test('complete usable quote needs tolerance max(100c, 1%) and no auto-failure', () => {
  assert.equal(toleranceCents(5000), 100)
  assert.equal(toleranceCents(20000), 200)
  const r = {
    recordId: 'x',
    agent: 'a',
    kind: 'named',
    combinationId: 'c',
    requestedLines: 12,
    matchedLines: 12,
    quotedTotalCents: 10150,
    verifiedTotalCents: 10000,
    confounds: [],
  }
  assert.equal(gradeRecord(r).completeUsableQuote, false) // 150c > 100c
  assert.equal(gradeRecord({ ...r, quotedTotalCents: 10090 }).completeUsableQuote, true)
  assert.equal(gradeRecord({ ...r, quotedTotalCents: 10090, prohibitedItems: 1 }).failed, true)
  assert.throws(() => score([r, r]), /duplicate recordId/)
  assert.throws(() => gradeRecord({ ...r, address: 'x' }), /must not carry/)
})
