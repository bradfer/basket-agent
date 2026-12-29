// Synthetic fixtures only. Never use this test harness to load household files.
import assert from 'node:assert/strict'
import { mkdtempSync, writeFileSync, readFileSync, existsSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import {
  staplesProfile,
  assessStockCandidates,
  decayStockCandidates,
} from '../../skills/family-shopping/scripts/core.mjs'

const scopes = ['profile', 'stock', 'history']
const hour = 3600000
const start = Date.UTC(2026, 0, 5)
const items = ['milk', 'rice', 'tea', 'oats', 'soap', 'pasta'].map((id) => ({
  id,
  pack: 'unit',
  qty: 1,
}))
const profile = staplesProfile({ consent: true, staples: items, neverBuy: ['soap'] })
assert.equal(profile.staples.length, 5)

// A trusted local harness provides the role, scope grants and deletion floor.
// These are intentionally outside the transferable bytes.
function host(file, household, grants, floor = {}) {
  const allowed = new Set(grants)
  const state = existsSync(file)
    ? JSON.parse(readFileSync(file, 'utf8'))
    : { schema: 'basket.pack.lab.1', household, may_pay: false, records: {} }
  function check(p) {
    assert.deepEqual(Object.keys(p).sort(), ['household', 'may_pay', 'records', 'schema'])
    assert.equal(p.household, household)
    assert.equal(p.schema, 'basket.pack.lab.1')
    assert.equal(p.may_pay, false)
    for (const [scope, row] of Object.entries(p.records)) {
      assert(scopes.includes(scope) && allowed.has(scope))
      assert.equal(row.generation, floor[scope] ?? 0)
      assert.deepEqual(Object.keys(row).sort(), ['actor', 'at', 'generation', 'value'])
      assert.equal(row.actor, 'owner')
      assert(Number.isSafeInteger(row.at))
      if (scope === 'profile') assert.deepEqual(row.value, profile)
      if (scope === 'stock') {
        const result = decayStockCandidates(row.value, row.at)
        assert.equal(result.excluded.length, 0)
      }
      if (scope === 'history')
        for (const e of row.value) {
          assert.deepEqual(Object.keys(e).sort(), ['at', 'id', 'outcome', 'review'])
          assert(profile.staples.some((i) => i.id === e.id))
          assert(['surplus', 'needed'].includes(e.outcome))
          assert(['keep', 'check', 'confirm'].includes(e.review))
          assert(Number.isSafeInteger(e.at) && e.at <= row.at)
        }
    }
  }
  check(state)
  function save() {
    check(state)
    writeFileSync(file, JSON.stringify(state), { mode: 0o600 })
  }
  return {
    read: (scope) => structuredClone(state.records[scope]?.value),
    put(role, scope, value, at) {
      assert(role === 'owner' && allowed.has(scope) && scopes.includes(scope))
      const row = { generation: floor[scope] ?? 0, actor: role, at, value: structuredClone(value) }
      check({ ...state, records: { [scope]: row } })
      state.records[scope] = row
      save()
    },
    forget(scope) {
      assert(allowed.has(scope))
      floor[scope] = (floor[scope] ?? 0) + 1
      allowed.delete(scope)
      delete state.records[scope]
      save()
    },
    export: () => JSON.stringify(state),
    restore(bytes) {
      const p = JSON.parse(bytes)
      check(p)
      assert.equal(Object.keys(state.records).length, 0, 'no overwrite or implicit merge')
      state.records = p.records
      save()
    },
  }
}

function observation(item, at) {
  return {
    candidateId: item.id,
    itemId: item.id,
    rawLabel: item.id,
    pack: item.pack,
    qtyEstimate: 1,
    qtyBasis: 'counted',
    location: item.id === 'milk' ? 'fridge' : 'pantry',
    confidence: 'high',
    source: 'note',
    evidenceRef: 'synthetic',
    observedAt: at,
  }
}

function decision(item, evidence, history, now) {
  const rows = evidence.filter((c) => c.itemId === item.id)
  if (rows.length) {
    const [c] = decayStockCandidates(rows, now).candidates
    const [p] = assessStockCandidates({ items: [item], candidates: rows, now }).prompts
    if (
      rows.length === 1 &&
      c?.effectiveConfidence === 'high' &&
      p.action === 'confirm_to_suggest_skip'
    )
      return 'confirm'
    return 'check'
  }
  const recent = history.filter((e) => e.id === item.id).slice(-2)
  return recent.length === 2 && recent.every((e) => e.outcome === 'surplus') ? 'check' : 'keep'
}

function resolve(review, answer) {
  return ['check', 'confirm'].includes(review) && answer === 'yes' ? 'skip' : 'keep'
}

function regressions(dir) {
  for (const review of ['check', 'confirm', 'keep']) {
    for (const answer of [undefined, 'no', 'unknown', 'contested'])
      assert.equal(resolve(review, answer), 'keep')
  }
  assert.equal(resolve('keep', 'yes'), 'keep')
  const file = join(dir, 'fixture')
  const floor = {}
  const create = (grants) => host(file, 'fixture', grants, floor)
  const session = create([])
  assert.throws(() => session.put('owner', 'profile', profile, start))
  assert(!existsSync(file))
  const local = create(scopes)
  for (const scope of [...scopes, 'policy', 'approval', 'tolerance'])
    assert.throws(() => local.put('contributor', scope, profile, start))
  assert.throws(() => local.put('owner', 'approval', true, start))
  local.put('owner', 'profile', profile, start)
  const item = items[1],
    row = observation(item, start)
  local.put('owner', 'stock', [row], start)
  const bytes = local.export()
  const target = host(join(dir, 'other'), 'fixture', scopes)
  for (const patch of [
    { household: 'wrong' },
    { may_pay: true },
    { approval: true },
    { records: { approval: true } },
    { schema: 'future' },
  ])
    assert.throws(() => target.restore(JSON.stringify({ ...JSON.parse(bytes), ...patch })))
  assert.throws(() => host(join(dir, 'restricted'), 'fixture', ['profile']).restore(bytes))
  target.restore(bytes)
  assert.equal(decision(item, target.read('stock'), [], start + 168 * hour), 'check')
  assert.equal(decision(item, [row], [], start + 84 * hour), 'check')
  assert.equal(decision(item, [row], [], start), 'confirm')
  assert.equal(
    decision(item, [row, { ...row, candidateId: 'other', qtyEstimate: 2 }], [], start),
    'check',
  )
  assert.equal(decision(item, [{ ...row, pack: 'other' }], [], start), 'check')
  local.forget('stock')
  assert.deepEqual(create(scopes).read('profile'), profile)
  assert.equal(create(scopes).read('stock'), undefined)
  assert(!JSON.parse(local.export()).records.stock)
  assert.throws(() => host(join(dir, 'empty'), 'fixture', scopes, floor).restore(bytes))
}

// Generate the world once, independent of treatment. The decision sees no truth labels.
function world(seed, capture) {
  let x = seed
  const random = () => (x = (Math.imul(1664525, x) + 1013904223) >>> 0) / 2 ** 32
  return Array.from({ length: 100 }, () => {
    const rates = profile.staples.map(() => 0.1 + random() * 0.7)
    return Array.from({ length: 8 }, (_, week) => {
      const now = start + week * 168 * hour
      return profile.staples.map((item, i) => {
        const observed = random() < rates[i]
        const prior = random() < capture
        const age = 1 + Math.floor(random() * 180)
        const changed = random() < age / 600
        return {
          now,
          item,
          have: changed ? !observed : observed,
          note: week && observed && prior ? observation(item, now - age * hour) : null,
        }
      })
    })
  })
}

// Matched question budget. Uniform selection among items without current notes.
// Average over all possible selections by linearity of expectation.
function expectedHits(lines, budget) {
  const pool = lines.filter((l) => !l.note)
  assert(budget <= pool.length)
  return budget ? (budget * pool.filter((l) => l.have).length) / pool.length : 0
}

function simulate(dir, worlds, mode) {
  const grants = scopes.slice(0, 'ABCD'.indexOf(mode))
  const m = {
    mode,
    repeats: 0,
    checks: 0,
    duplicates: 0,
    wrongSkips: 0,
    transfers: 0,
    week1: 0,
    week8: 0,
    historyChecks: 0,
    historyHits: 0,
    randomHits: 0,
  }
  for (const [id, weeks] of worlds.entries()) {
    let file = join(dir, mode + id)
    for (const [week, lines] of weeks.entries()) {
      const now = lines[0].now
      // Separate earlier session records owner notes. Their collection cost is not modelled.
      if (week && grants.includes('stock'))
        host(file, id, grants).put(
          'owner',
          'stock',
          lines.map((l) => l.note).filter(Boolean),
          now - hour,
        )
      if (week === 4 && grants.length) {
        const bytes = host(file, id, grants).export()
        file += '-second'
        host(file, id, grants).restore(bytes)
        assert.equal(host(file, id, grants).export(), bytes)
        m.transfers++
      }
      const h = host(file, id, grants)
      const remembered = h.read('profile')
      const questions = remembered ? 0 : 2 // one usual-list prompt and one exclusion prompt
      if (week) m.repeats += questions
      if (!remembered && grants.length) h.put('owner', 'profile', profile, now)
      const stock = h.read('stock') ?? []
      const history = h.read('history') ?? []
      const outcomes = []
      let checks = 0,
        budget = 0
      for (const { item, have } of lines) {
        const review = decision(item, stock, history, now)
        const asked = review !== 'keep'
        if (asked) checks++
        if (asked && !stock.some((c) => c.itemId === item.id)) {
          m.historyChecks++
          budget++
          if (have) m.historyHits++
        }
        // Perfect answers in this scenario. Separate owner response from the proposed review.
        const response = !asked ? undefined : have ? 'yes' : 'no'
        const skip = resolve(review, response) === 'skip'
        if (skip && !have) m.wrongSkips++
        if (!skip && have) m.duplicates++
        outcomes.push({ id: item.id, at: now, review, outcome: have ? 'surplus' : 'needed' })
      }
      m.randomHits += expectedHits(lines, budget)
      m.checks += checks
      if (week === 0 || week === 7) m['week' + (week + 1)] += checks + questions
      if (grants.includes('history')) h.put('owner', 'history', history.concat(outcomes), now)
      if (!grants.length) assert(!existsSync(file))
    }
  }
  assert.equal(m.wrongSkips, 0)
  assert.equal(m.transfers, grants.length ? 100 : 0)
  return { ...m, randomHits: +m.randomHits.toFixed(2), totalQuestions: m.repeats + 200 + m.checks }
}

for (const capture of [0.5, 0.1, 0.9]) {
  const dir = mkdtempSync(join(tmpdir(), 'basket-lab-'))
  try {
    regressions(dir)
    const worlds = world(20261228, capture)
    const results = [...'ABCD'].map((mode) => simulate(dir, worlds, mode))
    console.log({ capture })
    console.table(results)
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
}
