import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, readdirSync, readFileSync, writeFileSync, existsSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { createLocalStore, createSessionStore } from './store.mjs'
import {
  buildGroupedReview,
  applyGroupedReview,
  parseGroupedReply,
  exampleReview,
} from './review.mjs'

const NOW = Date.UTC(2026, 0, 12)
const now = () => NOW
const profile = {
  staples: [
    { id: 'rice', pack: '1kg', qty: 1 },
    { id: 'milk', pack: '2L', qty: 1 },
  ],
  neverBuy: ['soap'],
}
const stock = {
  observations: [
    {
      itemId: 'rice',
      pack: '1kg',
      qty: 1,
      qtyBasis: 'counted',
      source: 'note',
      location: 'pantry',
      confidence: 'high',
      observedAt: NOW - 86400000,
      recordedAt: NOW - 86400000,
      expiresAt: NOW + 6 * 86400000,
      confirmation: 'confirmed',
    },
  ],
}
const dir = () => mkdtempSync(join(tmpdir(), 'basket-mem-next-'))

test('session mode: zero files, default no writes, separate grants', () => {
  const d = dir()
  const s = createSessionStore({ household: 'hh-a', now })
  assert.throws(() => s.write('profile', profile), /scope_not_granted/)
  s.grant('profile')
  s.write('profile', profile)
  assert.throws(() => s.write('stock', stock), /scope_not_granted/)
  assert.throws(() => s.read('stock'), /scope_not_granted/)
  assert.equal(s.read('profile').staples.length, 2)
  assert.deepEqual(readdirSync(d), [])
  assert.equal(s.status().may_pay, false)
})

test('local: profile-only and stock-only, restart, two households', () => {
  const d1 = dir(),
    d2 = dir()
  let a = createLocalStore({ dir: d1, household: 'hh-a', now })
  assert.deepEqual(readdirSync(d1), []) // default: no writes
  a.grant('profile')
  a.write('profile', profile)
  assert.throws(() => a.write('stock', stock), /scope_not_granted/)
  a = createLocalStore({ dir: d1, household: 'hh-a', now }) // restart
  assert.equal(a.read('profile').neverBuy[0], 'soap')
  const b = createLocalStore({ dir: d2, household: 'hh-b', now })
  b.grant('stock')
  b.write('stock', stock)
  assert.throws(() => b.read('profile'), /scope_not_granted/)
  assert.equal(b.read('stock').observations[0].itemId, 'rice')
  // Wrong household on same files is unreadable, never reset.
  const wrong = createLocalStore({ dir: d1, household: 'hh-b', now })
  assert.equal(wrong.status().state, 'unreadable')
  assert.throws(() => wrong.grant('stock'), /unreadable_pack/)
})

test('owner edits, contributor attempts, injected authority rejected', () => {
  const s = createSessionStore({ household: 'hh-a', now })
  s.grant('profile')
  s.grant('stock')
  const c = createSessionStore({ household: 'hh-a', actorRole: 'contributor', now })
  assert.throws(() => c.grant('profile'), /unauthorised/)
  assert.throws(() => c.write('profile', profile), /unauthorised/)
  assert.throws(() => s.write('profile', { ...profile, approval: true }), /unknown_field|injected/)
  assert.throws(
    () => s.write('stock', { observations: [{ ...stock.observations[0], role: 'owner' }] }),
    /unknown_observation|injected/,
  )
  assert.throws(
    () => s.write('stock', { observations: [{ ...stock.observations[0], observedAt: NOW + 1 }] }),
    /future_timestamp/,
  )
  assert.throws(
    () => s.write('profile', { staples: [], neverBuy: [], allergy: 'nuts' }),
    /unknown_field|injected/,
  )
  const edited = s.write('profile', { staples: profile.staples, neverBuy: [] })
  assert.match(edited.reason, /owner confirmed/)
})

test('corrupt and interrupted writes preserve last valid state', () => {
  const d = dir()
  const s = createLocalStore({ dir: d, household: 'hh-a', now })
  s.grant('profile')
  s.write('profile', profile)
  const before = readFileSync(join(d, 'pack.json'), 'utf8')
  const failing = createLocalStore({ dir: d, household: 'hh-a', now, failBeforeRename: true })
  assert.throws(() => failing.write('profile', { staples: [], neverBuy: [] }), /interrupted_write/)
  assert.equal(readFileSync(join(d, 'pack.json'), 'utf8'), before)
  writeFileSync(join(d, 'pack.json'), '{corrupt')
  const corrupt = createLocalStore({ dir: d, household: 'hh-a', now })
  assert.equal(corrupt.status().state, 'unreadable')
  assert.throws(() => corrupt.write('profile', profile), /unreadable_pack/)
  assert.equal(readFileSync(join(d, 'pack.json'), 'utf8'), '{corrupt')
})

test('concurrent revisions: stale writer rejected', () => {
  const d = dir()
  const a = createLocalStore({ dir: d, household: 'hh-a', now })
  a.grant('profile')
  const b = createLocalStore({ dir: d, household: 'hh-a', now })
  a.write('profile', profile)
  assert.throws(() => b.write('profile', { staples: [], neverBuy: [] }), /stale_revision/)
  assert.throws(() => a.write('profile', profile, { expectedRevision: 99 }), /stale_revision/)
})

test('revoke stops use, forget scoped, regrant, stale restore blocked', () => {
  const d = dir()
  let s = createLocalStore({ dir: d, household: 'hh-a', now })
  s.grant('profile')
  s.grant('stock')
  s.write('profile', profile)
  s.write('stock', stock)
  const oldExport = s.export()
  assert.ok(!oldExport.includes('authority') && !oldExport.includes('grants'))
  s.revoke('stock')
  assert.throws(() => s.read('stock'), /scope_not_granted/)
  assert.throws(() => s.write('stock', stock), /scope_not_granted/)
  assert.ok(!JSON.parse(s.export()).records.stock)
  s.grant('stock')
  assert.equal(s.read('stock').observations.length, 1)
  s.forget('stock')
  assert.equal(s.read('profile').staples.length, 2) // unrelated preserved
  assert.throws(() => s.read('stock'), /scope_not_granted/)
  // Fresh process on original device: old generation blocked.
  s = createLocalStore({ dir: d, household: 'hh-a', now })
  s.grant('stock')
  assert.throws(() => s.import(oldExport), /forgotten_generation|import_conflict/)
  // Regrant + fresh write works at new generation.
  s.write('stock', stock)
  assert.equal(s.read('stock').observations.length, 1)
})

test('import: no inherited authority, wrong household/version/may_pay', () => {
  const src = createSessionStore({ household: 'hh-a', now })
  src.grant('profile')
  src.write('profile', profile)
  const bytes = src.export()
  const dst = createSessionStore({ household: 'hh-a', now })
  assert.throws(() => dst.import(bytes), /scope_not_granted/) // grant not imported
  dst.grant('profile')
  dst.import(bytes)
  assert.equal(dst.read('profile').staples.length, 2)
  for (const patch of [
    { household: 'hh-b' },
    { may_pay: true },
    { schema: 'future' },
    { approval: true },
    { grants: ['stock'] },
  ]) {
    const t = createSessionStore({ household: 'hh-a', now })
    t.grant('profile')
    assert.throws(() => t.import(JSON.stringify({ ...JSON.parse(bytes), ...patch })))
  }
})

test('grouped review example: Rice yes, milk unsure, tea omitted', () => {
  const review = exampleReview(NOW)
  assert.deepEqual(review.groups, { fresh: ['rice'], stale: ['milk'], conflicting: ['tea'] })
  assert.match(review.prompt, /keep anything you leave unanswered/)
  const { answers } = parseGroupedReply('Rice yes, milk unsure', review)
  const out = applyGroupedReview(review, { answers }, { now: NOW })
  assert.deepEqual(
    out.lines.map((l) => [l.id, l.action]),
    [
      ['rice', 'covered'],
      ['milk', 'keep'],
      ['tea', 'keep'],
    ],
  )
  assert.equal(out.approval, null)
  assert.equal(out.may_pay, false)
})

test('grouped review negatives: silence, bare yes, conflict, replay, expiry', () => {
  for (const reply of [{ answers: {} }, { answers: { rice: 'maybe' } }, { keepAll: true }]) {
    const out = applyGroupedReview(exampleReview(NOW), reply, { now: NOW })
    assert.ok(out.lines.every((l) => l.action === 'keep'))
  }
  const bare = parseGroupedReply('yes', exampleReview(NOW))
  assert.equal(bare.ambiguous, true)
  const conflict = applyGroupedReview(
    exampleReview(NOW),
    { answerSets: [{ rice: 'confirm' }, { rice: 'keep' }] },
    { now: NOW },
  )
  assert.equal(conflict.lines[0].action, 'keep')
  const r = exampleReview(NOW)
  applyGroupedReview(r, { answers: { rice: 'confirm' } }, { now: NOW })
  assert.throws(
    () => applyGroupedReview(r, { answers: { rice: 'confirm' } }, { now: NOW }),
    /replayed_reply/,
  )
  const expired = applyGroupedReview(
    exampleReview(NOW),
    { answers: { rice: 'confirm' } },
    { now: NOW + 8 * 86400000 },
  )
  assert.equal(expired.lines[0].action, 'keep')
  assert.throws(
    () => applyGroupedReview(exampleReview(NOW), { answers: {} }, { household: 'other', now: NOW }),
    /invalidated_household/,
  )
  assert.throws(
    () => applyGroupedReview(exampleReview(NOW), { answers: {} }, { revision: 99, now: NOW }),
    /invalidated_revision/,
  )
})

test('grouped review: stale evidence alone cannot skip; owner confirm now can, conflict cannot', () => {
  const staleYes = applyGroupedReview(
    exampleReview(NOW),
    { answers: { milk: 'confirm', tea: 'confirm' } },
    { now: NOW },
  )
  assert.deepEqual(
    staleYes.lines.map((l) => l.action),
    ['keep', 'covered', 'keep'],
  )
  const corrected = applyGroupedReview(
    exampleReview(NOW),
    {
      answers: {
        milk: { action: 'correction', qty: 1, pack: '2L' },
        tea: { action: 'correction', qty: 0, pack: '80' },
      },
    },
    { now: NOW },
  )
  assert.deepEqual(
    corrected.lines.map((l) => l.action),
    ['keep', 'covered', 'keep'],
  )
  const empty = buildGroupedReview({ household: 'hh-a', listItems: [], observations: [], now: NOW })
  assert.equal(empty.prompt, null)
  assert.deepEqual(empty.items, [])
  const excl = buildGroupedReview({
    household: 'hh-a',
    now: NOW,
    profile: { neverBuy: ['soap'] },
    listItems: [{ id: 'soap', pack: 'unit', qty: 1 }],
    observations: [
      {
        itemId: 'soap',
        pack: 'unit',
        qty: 1,
        qtyBasis: 'counted',
        source: 'note',
        location: 'pantry',
        confidence: 'high',
        observedAt: NOW,
        recordedAt: NOW,
        expiresAt: NOW + 86400000,
        confirmation: 'confirmed',
      },
    ],
  })
  assert.deepEqual(excl.items, [])
  assert.equal(excl.excluded[0].reason, 'excluded_never_buy')
  assert.ok(!existsSync(join(dir(), 'pack.json')))
})

import {
  createLedger,
  summariseLedger,
  validateLedgerEvent,
  syntheticLedgerExample,
} from './ledger.mjs'

test('MEM-07 ledger: weighted catches, timing, transfer, carrying', () => {
  const s = syntheticLedgerExample()
  assert.equal(s.schema, 'basket.memory-ledger.v1')
  assert.equal(s.may_pay, false)
  assert.equal(s.weighted_catches, 4)
  assert.equal(s.weighted_interruptions, 4) // cooking 3 + weekend 1
  assert.equal(s.omission.rate, 0.5)
  assert.equal(s.transfer_flag, true) // parent_a captures, parent_b benefits
  assert.equal(s.correction_turns, 2)
  assert.equal(s.carrying.verdict, 'stopped_carrying_ahead')
  assert.deepEqual(s.turns_saved, {
    value: 170,
    label: 'engineering_only',
    pilot_success_criterion: false,
  })
  assert.equal('score' in s, false)
  assert.equal('composite' in s, false)
})

test('MEM-07 ledger: started carrying beats turns; rejections', () => {
  const s = summariseLedger(
    [
      {
        type: 'carrying_audit',
        at: 'x',
        stopped_carrying: ['olive oil'],
        started_carrying: ['checking prompts', 'fixing stock'],
      },
    ],
    { turnsSaved: 999 },
  )
  assert.equal(s.carrying.verdict, 'flag_human_judgement_required_lists_shown')
  assert.deepEqual(s.carrying.started_list, ['checking prompts', 'fixing stock'])
  for (const e of [
    { type: 'capture_labour', person: 'a', mode: 'per_item', items: 1, turns: 1, payment: 'x' },
    { type: 'interruption', timing: 'cooking', bearer: 'a', inferred_health: true },
    { type: 'consequential_catch', kind: 'other', weight: 9, prevented: 'x', person: 'a' },
    { type: 'unknown' },
    { type: 'capture_labour', person: 'a b', mode: 'bundled', items: 1, turns: 1 },
  ])
    assert.throws(() => validateLedgerEvent(e), /invalid_ledger_event/)
  const l = createLedger()
  l.record({ type: 'interruption', timing: 'evening', bearer: 'parent_a' })
  assert.equal(l.summarise().weighted_interruptions, 2)
  assert.equal(l.may_pay, false)
})

test('MEM-08 ledger fixes: provenance, sensitivity, fat-tail, vetoes', () => {
  const base = syntheticLedgerExample()
  assert.equal(base.weights.provenance.chosen_by, 'basket_default')
  assert.equal(base.unweighted.catches, 2)
  assert.equal(base.unweighted.interruptions, 2)
  // Sensitivity flip -> too close
  const flip = summariseLedger([
    { type: 'consequential_catch', kind: 'other', weight: 2, prevented: 'x', person: 'a' },
    { type: 'interruption', timing: 'cooking', bearer: 'a' },
  ])
  assert.equal(flip.sensitivity.verdict, 'too_close_to_call_on_these_weights')
  // Fat tail: severe miss not offset by many weight-1
  const fat = summariseLedger([
    ...Array.from({ length: 10 }, () => ({
      type: 'consequential_catch',
      kind: 'wasted_duplicate',
      weight: 1,
      prevented: 'dup',
      person: 'a',
    })),
    {
      type: 'omission_sample',
      sampled_at: 'x',
      missed: [{ label: 'derailed dinner', severity: 'severe' }],
      should_have_surfaced: ['dinner'],
      owner_confirmed: true,
    },
  ])
  assert.equal(fat.fat_tail.verdict, 'severe_miss_present_not_offset_by_volume')
  assert.equal(fat.fat_tail.volume_cancels_severity, false)
  // MEM-09 supersedes text-inferred immediate veto: audit text alone
  // never labels resentment; bearer self-report required (below).
  const imm = summariseLedger([
    {
      type: 'carrying_audit',
      at: 'x',
      stopped_carrying: ['a', 'b', 'c'],
      started_carrying: ['resentment at prompts'],
    },
  ])
  assert.equal(imm.carrying.verdict, 'stopped_carrying_ahead')
  assert.deepEqual(imm.carrying.immediate_veto_items, [])
  const twice = summariseLedger([
    { type: 'carrying_audit', at: '1', stopped_carrying: ['a'], started_carrying: ['x'] },
    { type: 'carrying_audit', at: '2', stopped_carrying: ['a'], started_carrying: ['y'] },
  ])
  assert.equal(twice.carrying.verdict, 'veto_flagged_twice_pause_and_redesign')
  // Custom weights provenance
  const custom = summariseLedger(
    [{ type: 'interruption', timing: 'weekend_morning', bearer: 'a' }],
    {
      weights: {
        timing: { weekend_morning: 3 },
        provenance: { chosen_by: 'owner', chosen_at: '2027-01-01' },
      },
    },
  )
  assert.equal(custom.weighted_interruptions, 3)
  assert.equal(custom.weights.provenance.chosen_by, 'owner')
})

test('MEM-09 meta-weights: range provenance, anchors, bearer flip', () => {
  const events = [
    { type: 'consequential_catch', kind: 'other', weight: 3, prevented: 'x', person: 'parent_b' },
    { type: 'interruption', timing: 'cooking', bearer: 'parent_a' },
  ]
  // Default range: provenance + pre-committed, equal anchor present
  const base = summariseLedger(events)
  assert.equal(base.sensitivity.range.provenance.chosen_by, 'basket_default')
  assert.equal(base.sensitivity.range.pre_committed, true)
  assert.ok(base.sensitivity.anchors.some((a) => a.name === 'equal_weights' && a.net === 2))
  assert.equal(base.sensitivity.too_close_is_information, true)
  // Post-hoc range = negotiation, not a sensitivity check
  const post = summariseLedger(events, {
    verdictSeenAt: '2026-12-29',
    sensitivityRange: {
      sets: [{ cooking: 1 }],
      provenance: {
        chosen_by: 'parent_b',
        chosen_at: '2026-12-30',
        committed_before_verdict: false,
      },
    },
  })
  assert.equal(post.sensitivity.verdict, 'post_hoc_range_negotiation_not_a_sensitivity_check')
  assert.equal(post.sensitivity.range.pre_committed, false)
  // Range with no provenance is flagged, not silently trusted
  const bare = summariseLedger(events, { sensitivityRange: { sets: [{ cooking: 1 }] } })
  assert.equal(bare.sensitivity.range.provenance.chosen_by, 'unspecified')
  assert.equal(bare.sensitivity.range.pre_committed, false)
  // Bearer weights flip sign vs chosen -> transfer flag
  const flip = summariseLedger(events, {
    bearerWeights: {
      parent_a: {
        timing: { cooking: 5 },
        provenance: { chosen_by: 'parent_a', chosen_at: '2026-12-29' },
      },
      parent_b: { timing: { cooking: 1 } },
    },
  })
  assert.equal(flip.sensitivity.bearer_nets.parent_a, -2)
  assert.equal(flip.sensitivity.bearer_weight_disagreement, true)
  assert.equal(flip.transfer_flag, true)
  assert.ok(flip.transfer_reasons.includes('bearer_weight_flip'))
  assert.ok(flip.sensitivity.anchors.some((a) => a.name === 'bearer_weights:parent_a'))
})

test('MEM-09 bearer-only veto: pause-confirm, private, review moment', () => {
  // Only bearer may label; inferred/other-labelled rejected
  for (const e of [
    {
      type: 'veto_label',
      bearer: 'parent_a',
      label: 'resentment',
      labelled_by: 'parent_b',
      source: 'bearer_self_report',
    },
    {
      type: 'veto_label',
      bearer: 'parent_a',
      label: 'monitoring',
      labelled_by: 'parent_a',
      source: 'classifier',
    },
    {
      type: 'veto_confirmation',
      bearer: 'parent_a',
      confirmed_by: 'parent_b',
      decision: 'confirm',
    },
  ])
    assert.throws(() => validateLedgerEvent(e), /invalid_ledger_event/)
  const paused = summariseLedger([
    { type: 'carrying_audit', at: 'x', stopped_carrying: ['a'], started_carrying: [] },
    {
      type: 'veto_label',
      bearer: 'parent_a',
      label: 'resentment',
      labelled_by: 'parent_a',
      source: 'bearer_self_report',
      at: '2026-12-29',
      note: 'private bearer words',
    },
  ])
  assert.equal(paused.carrying.verdict, 'pause_and_confirm_with_bearer')
  assert.equal(paused.carrying.veto.automatic_kill, false)
  assert.equal(paused.carrying.veto.household_visible, 'pause_flag_only')
  assert.equal(JSON.stringify(paused).includes('private bearer words'), false)
  const confirmed = summariseLedger([
    {
      type: 'veto_label',
      bearer: 'parent_a',
      label: 'monitoring',
      labelled_by: 'parent_a',
      source: 'bearer_self_report',
    },
    {
      type: 'veto_confirmation',
      bearer: 'parent_a',
      confirmed_by: 'parent_a',
      decision: 'confirm',
    },
  ])
  assert.equal(confirmed.carrying.verdict, 'veto_confirmed_by_bearer_pause_and_redesign')
  const withdrawn = summariseLedger([
    {
      type: 'veto_label',
      bearer: 'parent_a',
      label: 'feeding_memory',
      labelled_by: 'parent_a',
      source: 'bearer_self_report',
    },
    {
      type: 'veto_confirmation',
      bearer: 'parent_a',
      confirmed_by: 'parent_a',
      decision: 'withdraw',
    },
  ])
  assert.equal(withdrawn.carrying.verdict, 'veto_withdrawn_by_bearer')
  // Provenance review moment
  assert.match(paused.provenance_review.status, /review_due/)
  const reviewed = summariseLedger([
    {
      type: 'provenance_review',
      reviewer: 'parent_a',
      at: '2026-12-29',
      scope: ['weights', 'sensitivity_range'],
      outcome: 'disagreed',
    },
  ])
  assert.equal(reviewed.provenance_review.status, 'reviewed')
  assert.equal(reviewed.provenance_review.disagreement_recorded, true)
  assert.equal(reviewed.may_pay, false)
})
