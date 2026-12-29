// MEM-04/06 deterministic synthetic runner. Same world/seed as MEM-01
// (experiments/memory/run.mjs, untouched). Ground truth (`have`) is used
// only to score outcomes and simulate owner answers, never by decision().
import {
  staplesProfile,
  assessStockCandidates,
  decayStockCandidates,
} from '../../skills/family-shopping/scripts/core.mjs'

const hour = 3600000,
  start = Date.UTC(2026, 0, 5)
const items = ['milk', 'rice', 'tea', 'oats', 'soap', 'pasta'].map((id) => ({
  id,
  pack: 'unit',
  qty: 1,
}))
const profile = staplesProfile({ consent: true, staples: items, neverBuy: ['soap'] })
const round = (x, n = 2) => +x.toFixed(n)
const quantile = (xs, q) => {
  const s = [...xs].sort((a, b) => a - b)
  return s[Math.min(s.length - 1, Math.floor(q * s.length))]
}
const hash01 = (...ns) => {
  let x = 2166136261
  for (const n of ns) x = Math.imul(x ^ (n + 1), 16777619) >>> 0
  return x / 2 ** 32
}

function observation(item, at, qty = 1) {
  return {
    candidateId: item.id,
    itemId: item.id,
    rawLabel: item.id,
    pack: item.pack,
    qtyEstimate: qty,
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

// Identical generation to MEM-01.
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

function simulate(worlds, mode, stress = null) {
  const grants = {
    A: [],
    B: ['profile'],
    C: ['profile', 'stock'],
    D: ['profile', 'stock', 'history'],
    E: ['profile', 'stock'],
  }[mode]
  const m = {
    mode,
    turnsExclCapture: 0,
    decisions: 0,
    repeatedProfilePrompts: 0,
    noteItems: 0,
    noteBundles: 0,
    consentActions: 0,
    corrections: 0,
    unresolved: 0,
    conflicts: 0,
    duplicates: 0,
    wrongSkips: 0,
    userMisreports: 0,
    ruleFailures: 0,
    checks: 0,
    reviewTurns: 0,
    week1Turns: 0,
    week8TurnsExclCapture: 0,
  }
  const perHousehold = []
  for (const [hid, weeks] of worlds.entries()) {
    const h = { turns: 0, duplicates: 0 }
    let history = []
    const excludedId =
      stress === 'changing_exclusions' ? profile.staples[hid % profile.staples.length].id : null
    for (const [week, allLines] of weeks.entries()) {
      const now = allLines[0].now
      const lines =
        stress === 'changing_exclusions' && week >= 4
          ? allLines.filter((l) => l.item.id !== excludedId)
          : allLines
      let turns = 0
      // Profile prompts / consent / exclusion correction.
      if (mode === 'A') {
        turns += 2
        m.decisions += 2
        if (week) m.repeatedProfilePrompts += 2
      } else if (week === 0) {
        turns += 2 + grants.length
        m.decisions += 2 + grants.length
        m.consentActions += grants.length
      }
      if (stress === 'changing_exclusions' && week === 4 && mode !== 'A') {
        turns += 1
        m.decisions += 1
        m.corrections += 1
      }
      const notes = week && grants.includes('stock') ? lines.map((l) => l.note).filter(Boolean) : []
      m.noteItems += notes.length
      if (notes.length) m.noteBundles += 1
      let evidence = [...notes]
      if (stress === 'conflicting_contributions') {
        const extra = notes
          .filter((n, i) => hash01(hid, week, i, 7) < 0.2)
          .map((n) => ({ ...n, candidateId: n.candidateId + '-b', qtyEstimate: 2 }))
        m.conflicts += extra.length
        evidence = [...evidence, ...extra]
      }
      const outcomes = []
      let checks = 0
      for (const [i, { item, have }] of lines.entries()) {
        const review = decision(item, evidence, mode === 'D' ? history : [], now)
        const asked = review !== 'keep'
        if (asked) {
          checks++
          m.decisions++
        }
        let answer = !asked ? undefined : have ? 'yes' : 'no'
        if (asked && stress === 'missing_replies' && hash01(hid, week, i, 11) < 0.3) {
          answer = undefined
          m.unresolved++
        }
        if (asked && stress === 'incorrect_observations' && hash01(hid, week, i, 13) < 0.1) {
          answer = answer === 'yes' ? 'no' : 'yes'
          m.userMisreports++
        }
        // Frozen MEM-01 semantics: owner yes at shop time is a new
        // observation of cover. Stale evidence alone never skips (asked
        // first); conflicting quantities keep even on yes (MEM-03).
        const rows = evidence.filter((c) => c.itemId === item.id)
        const conflicting = new Set(rows.map((r) => `${r.pack}:${r.qtyEstimate}`)).size > 1
        const skip = asked && answer === 'yes' && !conflicting
        if (skip && !have) {
          m.wrongSkips++
          if (stress !== 'incorrect_observations') m.ruleFailures++
        }
        if (!skip && have) {
          m.duplicates++
          h.duplicates++
        }
        outcomes.push({ id: item.id, at: now, review, outcome: have ? 'surplus' : 'needed' })
      }
      m.checks += checks
      const reviewTurns = mode === 'E' ? (checks ? 1 : 0) : checks
      m.reviewTurns += reviewTurns
      turns += reviewTurns
      m.turnsExclCapture += turns
      h.turns += turns
      if (week === 0) m.week1Turns += turns
      if (week === 7) m.week8TurnsExclCapture += turns
      history = history.concat(outcomes)
    }
    perHousehold.push(h)
  }
  const shops = worlds.length * 8
  return {
    ...m,
    frozenTotalQuestions: m.repeatedProfilePrompts + 200 + m.checks,
    turnsFreeNotes: m.turnsExclCapture,
    turnsDeliberatePerItem: m.turnsExclCapture + m.noteItems,
    turnsDeliberatePerBundle: m.turnsExclCapture + m.noteBundles,
    perHouseholdWeek: {
      turnsExclCapture: round(m.turnsExclCapture / shops),
      duplicates: round(m.duplicates / shops),
      decisions: round(m.decisions / shops),
    },
    week1TurnsPerHousehold: round(m.week1Turns / worlds.length),
    week8TurnsPerHouseholdExclCapture: round(m.week8TurnsExclCapture / worlds.length),
    householdTurnsMedian: quantile(
      perHousehold.map((h) => h.turns),
      0.5,
    ),
    householdTurnsP90: quantile(
      perHousehold.map((h) => h.turns),
      0.9,
    ),
    householdDuplicatesMedian: quantile(
      perHousehold.map((h) => h.duplicates),
      0.5,
    ),
    householdDuplicatesP90: quantile(
      perHousehold.map((h) => h.duplicates),
      0.9,
    ),
  }
}

function mem06(worlds, missingOutcomes = false) {
  const budgets = [0, 1, 2]
  const out = {}
  for (const budget of budgets) {
    let checks = 0,
      catches = 0,
      falsePrompts = 0,
      shops = 0,
      flaggedShops = 0,
      uniformCatches = 0
    const perHouseholdCatches = []
    for (const [hid, weeks] of worlds.entries()) {
      let history = [],
        hCatches = 0
      for (const [week, lines] of weeks.entries()) {
        const pool = lines.filter((l) => !l.note)
        if (week >= 2 && budget > 0) {
          shops++
          const flagged = pool.filter((l) => {
            const recent = history.filter((e) => e.id === l.item.id).slice(-2)
            return recent.length === 2 && recent.every((e) => e.outcome === 'surplus')
          })
          if (flagged.length) flaggedShops++
          const chosen = flagged.slice(0, budget)
          checks += chosen.length
          for (const l of chosen)
            if (l.have) {
              catches++
              hCatches++
            } else falsePrompts++
          const b = Math.min(budget, pool.length)
          uniformCatches += pool.length ? (b * pool.filter((l) => l.have).length) / pool.length : 0
        }
        lines.forEach((l, i) => {
          if (missingOutcomes && hash01(hid, week, i, 17) < 0.3) return
          history.push({ id: l.item.id, outcome: l.have ? 'surplus' : 'needed' })
        })
      }
      perHouseholdCatches.push(hCatches)
    }
    out[`budget${budget}`] = {
      budget,
      eligibleShops: shops,
      history: {
        checks,
        catches,
        falsePrompts,
        catchesPer100Checks: checks ? round((catches / checks) * 100, 1) : null,
        flaggedShopCoverage: shops ? round(flaggedShops / shops, 3) : null,
        householdCatchesMedian: quantile(perHouseholdCatches, 0.5),
        householdCatchesP90: quantile(perHouseholdCatches, 0.9),
      },
      uniformExpected: {
        checks: budget * shops,
        catches: round(uniformCatches),
        catchesPer100Checks:
          budget && shops ? round((uniformCatches / (budget * shops)) * 100, 1) : null,
      },
      none: { checks: 0, catches: 0 },
    }
  }
  return out
}

const results = {
  schema: 'basket.memory-next.results.1',
  seed: 20261228,
  households: 100,
  weeks: 8,
  may_pay: false,
  note:
    'Synthetic proposals only; no realised purchases, savings or minutes. ' +
    'Time weights: none assigned. Capture counted as submissions, not minutes.',
  coverage: {},
  stress50: {},
  mem06: {},
}
for (const capture of [0.1, 0.5, 0.9]) {
  const worlds = world(20261228, capture)
  const arms = Object.fromEntries([...'ABCDE'].map((m) => [m, simulate(worlds, m)]))
  const { A, B, C, E } = arms
  arms.comparisons = {
    E_vs_C_grouping: {
      reviewTurnsSaved: C.reviewTurns - E.reviewTurns,
      identicalDuplicates: C.duplicates === E.duplicates,
      identicalWrongSkips: C.wrongSkips === E.wrongSkips,
    },
    E_vs_B_stockValue: {
      duplicatesAvoided: B.duplicates - E.duplicates,
      extraTurnsExclCapture: E.turnsExclCapture - B.turnsExclCapture,
    },
    E_vs_A_total: {
      turnsSavedFreeNotes: A.turnsExclCapture - E.turnsExclCapture,
      turnsSavedDeliberatePerItem: A.turnsExclCapture - E.turnsDeliberatePerItem,
      turnsSavedDeliberatePerBundle: A.turnsExclCapture - E.turnsDeliberatePerBundle,
      breakEvenTurnsPerNoteItem: E.noteItems
        ? round((A.turnsExclCapture - E.turnsExclCapture) / E.noteItems, 3)
        : null,
      breakEvenTurnsPerNoteBundle: E.noteBundles
        ? round((A.turnsExclCapture - E.turnsExclCapture) / E.noteBundles, 3)
        : null,
    },
  }
  if (capture === 0.5)
    arms.gates50 = {
      repeatedProfilePromptsDown40vsA: E.repeatedProfilePrompts <= A.repeatedProfilePrompts * 0.6,
      duplicatesDown30vsA: E.duplicates <= A.duplicates * 0.7,
      fewerReviewTurnsThanCIdenticalOutcomes:
        E.reviewTurns < C.reviewTurns && C.duplicates === E.duplicates,
      lowerTotalTurnsThanA_freeNotes: E.turnsFreeNotes < A.turnsExclCapture,
      lowerTotalTurnsThanA_deliberatePerItem: E.turnsDeliberatePerItem < A.turnsExclCapture,
      lowerTotalTurnsThanA_deliberatePerBundle: E.turnsDeliberatePerBundle < A.turnsExclCapture,
      hardStops: { wrongSkips: E.wrongSkips, ruleFailures: E.ruleFailures },
    }
  results.coverage[String(capture)] = arms
  results.mem06[String(capture)] = mem06(worlds)
}
const worlds50 = world(20261228, 0.5)
for (const stress of [
  'missing_replies',
  'incorrect_observations',
  'changing_exclusions',
  'conflicting_contributions',
])
  results.stress50[stress] = Object.fromEntries(
    ['B', 'C', 'E'].map((m) => [m, simulate(worlds50, m, stress)]),
  )
results.mem06.missingOutcomes50 = mem06(worlds50, true)
results.mem05 = {
  status: 'blocked',
  reason:
    'Two genuinely independent authorised host environments with the ' +
    'same pinned artifact, invocation evidence and consent were not ' +
    'available in this run. Two local files/processes do not count. ' +
    'Missing capability: independent host A and host B routes.',
}

if (process.argv.includes('--json')) console.log(JSON.stringify(results, null, 2))
else {
  for (const [capture, arms] of Object.entries(results.coverage)) {
    console.log({ capture: +capture })
    console.table(
      [...'ABCDE'].map((m) => {
        const a = arms[m]
        return {
          mode: m,
          turnsExclCapture: a.turnsExclCapture,
          turnsDeliberatePerItem: a.turnsDeliberatePerItem,
          checks: a.checks,
          reviewTurns: a.reviewTurns,
          noteItems: a.noteItems,
          duplicates: a.duplicates,
          wrongSkips: a.wrongSkips,
        }
      }),
    )
    console.log(arms.comparisons)
    if (arms.gates50) console.log('gates50', arms.gates50)
  }
  console.log('mem06@50%', JSON.stringify(results.mem06['0.5'], null, 2))
  console.log('mem05', results.mem05)
}
