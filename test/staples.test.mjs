import test from 'node:test'
import assert from 'node:assert/strict'
import {
  staplesProfile,
  forgetStaples,
  resolveVaguePack,
  confirmAssumedPack,
  photoConfidenceFlow,
  useFirstMealPlan,
  generateShoppingList,
  pilotMetrics,
} from '../skills/family-shopping/scripts/staples.mjs'
import { isReasonCode } from '../skills/family-shopping/scripts/reason-codes.mjs'

const NOW = Date.UTC(2026, 11, 26, 5, 0, 0) // Sat 26 Dec 2026
const cand = (patch = {}) => ({
  candidateId: 'c1',
  itemId: 'milk',
  rawLabel: 'milk',
  pack: '2L',
  qtyEstimate: 1,
  qtyBasis: 'counted',
  location: 'fridge',
  opened: false,
  confidence: 'high',
  source: 'note',
  evidenceRef: 'n1',
  observedAt: NOW - 60000,
  ...patch,
})

test('G-01 staples: session-only without consent, saved only with it', () => {
  const staples = [
    { id: 'milk', pack: '2L', qty: 1 },
    { id: 'eggs', pack: '12', qty: 1 },
  ]
  const session = staplesProfile({ staples })
  assert.equal(session.saved, false)
  assert.equal(session.retention, 'session-only')
  const saved = staplesProfile({ consent: true, staples, neverBuy: ['peanuts'] })
  assert.equal(saved.saved, true)
  assert.match(saved.forgetScope, /staples profile/)
  assert.match(forgetStaples().scope, /staples profile/)
  // Duplicate staples disagreeing are a conflict, never merged/summed.
  assert.throws(
    () => staplesProfile({ staples: [...staples, { id: 'milk', pack: '1L', qty: 2 }] }),
    /staple_conflict/,
  )
  assert.throws(() => staplesProfile({ staples: [{ id: 'x', pack: '1', qty: 1, card: 'y' }] }))
})

test('G-02 vague Tesco bags become labelled assumptions, never cover', () => {
  const spinach = resolveVaguePack({
    itemId: 'spinach',
    description: 'one big bag',
    retailer: 'Tesco',
  })
  assert.equal(spinach.assumedPack, '200g bag')
  assert.equal(spinach.canCover, false)
  assert.equal(spinach.qtyBasis, 'vague')
  assert.match(spinach.message, /confirm or correct/)
  const pasta = resolveVaguePack({ itemId: 'spinach-pasta', retailer: 'Tesco' })
  assert.equal(pasta.assumedPack, '500g bag')
  const unknown = resolveVaguePack({ itemId: 'quinoa' })
  assert.equal(unknown.assumedPack, null)
  assert.equal(unknown.reasonCode, 'BSK-STK-PACK-UNKNOWN')
  // Only owner confirmation turns an assumption into counted evidence.
  assert.equal(confirmAssumedPack({ itemId: 'spinach', assumedPack: '200g bag' }).canCover, false)
  const confirmed = confirmAssumedPack({
    itemId: 'spinach',
    assumedPack: '200g bag',
    ownerConfirmed: true,
    qty: 1,
  })
  assert.equal(confirmed.canCover, true)
  assert.equal(confirmed.qtyBasis, 'counted')
})

test('G-03 photo flow groups by consequence, questions only where needed', () => {
  const r = photoConfidenceFlow(
    [
      cand({ candidateId: 'clear', source: 'photo', evidenceRef: 'p1' }),
      cand({
        candidateId: 'fuzzy',
        itemId: 'eggs',
        rawLabel: 'eggs',
        pack: undefined,
        qtyEstimate: undefined,
        qtyBasis: 'estimated',
        confidence: 'medium',
        source: 'photo',
        evidenceRef: 'p2',
      }),
      cand({
        candidateId: 'tub',
        itemId: 'yoghurt',
        rawLabel: 'tub',
        pack: undefined,
        qtyEstimate: undefined,
        qtyBasis: 'vague',
        confidence: 'low',
        source: 'photo',
        evidenceRef: 'p3',
      }),
      cand({
        candidateId: 'med',
        rawLabel: 'medicine',
        kind: 'non_food',
        source: 'photo',
        evidenceRef: 'p4',
      }),
    ],
    NOW,
    { listItemIds: ['milk', 'eggs'] },
  )
  assert.deepEqual(
    r.groups.show.map((x) => x.candidateId),
    ['clear'],
  )
  assert.deepEqual(
    r.groups.confirm.map((x) => x.candidateId),
    ['fuzzy'],
  )
  assert.deepEqual(
    r.groups.ask.map((x) => x.candidateId),
    ['tub'],
  )
  assert.equal(r.excluded[0].reasonCode, 'BSK-STK-NON-FOOD-EXCLUDED')
  assert.ok(
    [...r.groups.show, ...r.groups.confirm, ...r.groups.ask].every(
      (x) => x.canCover === false && x.may_pay === false,
    ),
  )
})

test('G-04 use-first meal plan: earliest use-by first, templates only', () => {
  const stock = [
    cand({
      candidateId: 'chicken',
      itemId: 'chicken',
      rawLabel: 'chicken 1kg',
      pack: '1kg',
      useBy: { date: '2026-12-29', basis: 'user-stated' },
    }),
    cand({
      candidateId: 'rice',
      itemId: 'rice',
      rawLabel: 'rice 5kg',
      pack: '5kg',
      location: 'pantry',
    }),
    cand({
      candidateId: 'pasta',
      itemId: 'spinach-pasta',
      rawLabel: 'spinach pasta',
      pack: '500g bag',
      location: 'pantry',
    }),
    cand({
      candidateId: 'sauce',
      itemId: 'pasta-sauce',
      rawLabel: 'pasta sauce',
      pack: 'jar',
      useBy: { date: '2027-01-01', basis: 'user-stated' },
    }),
    cand({ candidateId: 'spinach', itemId: 'spinach', rawLabel: 'spinach bag', pack: '200g bag' }),
    cand({ candidateId: 'eggs', itemId: 'eggs', rawLabel: 'eggs', pack: '12' }),
    cand({
      candidateId: 'bread',
      itemId: 'bread',
      rawLabel: 'half loaf',
      pack: '800g loaf',
      opened: true,
    }),
  ]
  const r = useFirstMealPlan(stock, NOW)
  assert.equal(r.meals[0].id, 'chicken-rice') // Tue before Fri sauce
  assert.equal(r.meals[0].earliestUseBy, '2026-12-29')
  assert.ok(r.meals.some((m) => m.id === 'pasta-spinach-sauce'))
  assert.ok(r.useFirst.some((p) => p.action === 'use_first'))
  assert.ok(!JSON.stringify(r).match(/safe to eat|unsafe|throw away/i))
  // Missing core ingredient: template does not fire, nothing invented.
  const partial = useFirstMealPlan(
    stock.filter((c) => c.itemId !== 'rice'),
    NOW,
  )
  assert.ok(!partial.meals.some((m) => m.id === 'chicken-rice'))
})

test('G-05 list generation: below-minimum adds, unknown asks, covered skips', () => {
  const profile = staplesProfile({
    consent: true,
    neverBuy: ['peanuts'],
    staples: [
      { id: 'milk', pack: '2L', qty: 1 },
      { id: 'eggs', pack: '12', qty: 1 },
      { id: 'rice', pack: '5kg', qty: 1 },
      { id: 'peanuts', pack: '200g', qty: 1 },
    ],
  })
  const r = generateShoppingList({
    profile,
    confirmedStock: [
      { id: 'milk', pack: '2L', qty: 0 },
      { id: 'eggs', pack: '12', qty: 1 },
    ],
    tappedAdds: [{ id: 'feta', pack: '200g' }, { id: 'peanuts' }],
  })
  assert.deepEqual(
    r.items.map((i) => i.id),
    ['milk', 'feta'],
  )
  assert.ok(r.items.every((i) => i.needsExactTotalApproval && i.may_pay === false))
  assert.deepEqual(
    r.suggestedSkips.map((s) => s.id),
    ['eggs'],
  )
  assert.deepEqual(
    r.questions.map((q) => q.id),
    ['rice'],
  ) // unknown: ask, not add
  assert.throws(
    () =>
      generateShoppingList({
        profile,
        confirmedStock: [
          { id: 'milk', pack: '2L', qty: 1 },
          { id: 'milk', pack: '2L', qty: 1 },
        ],
      }),
    /stock_conflict/,
  )
})

test('G-06 pilot metrics: rates, sample size, guardrails, no claims', () => {
  const small = pilotMetrics({
    shops: 3,
    candidates: 30,
    corrections: 6,
    questionsAsked: 9,
    skipSuggested: 10,
    skipAccepted: 7,
    skipUndone: 1,
  })
  assert.equal(small.evidenceSufficient, false)
  assert.equal(small.candidateCorrectionRate, 0.2)
  assert.equal(small.confirmBurdenPerCandidate, 0.3)
  assert.equal(small.savingsClaim, null)
  const pilot = pilotMetrics({
    shops: 12,
    guardrailBreaches: 0,
    missedEssentials: 6,
    effortSecondsTotal: 1440,
  })
  assert.equal(pilot.evidenceSufficient, true)
  assert.equal(pilot.missedEssentialsPerShop, 0.5)
  assert.equal(pilot.effortSecondsPerShop, 120)
  assert.equal(pilot.guardrailsOk, true)
  for (const code of [
    'BSK-STK-STAPLES-CONSENT',
    'BSK-STK-PACK-ASSUMED',
    'BSK-STK-PHOTO-CONFIRM',
    'BSK-STK-USE-FIRST-PLAN',
    'BSK-STK-LIST-GENERATED',
    'BSK-STK-PILOT-METRICS',
  ]) {
    assert.ok(isReasonCode(code), code)
  }
})
