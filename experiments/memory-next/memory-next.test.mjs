import test from 'node:test'
import assert from 'node:assert/strict'
import {mkdtempSync, readdirSync, readFileSync, writeFileSync, existsSync}
  from 'node:fs'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {createLocalStore, createSessionStore} from './store.mjs'
import {buildGroupedReview, applyGroupedReview, parseGroupedReply,
  exampleReview} from './review.mjs'

const NOW = Date.UTC(2026, 0, 12)
const now = () => NOW
const profile = {staples: [{id: 'rice', pack: '1kg', qty: 1},
  {id: 'milk', pack: '2L', qty: 1}], neverBuy: ['soap']}
const stock = {observations: [{itemId: 'rice', pack: '1kg', qty: 1,
  qtyBasis: 'counted', source: 'note', location: 'pantry',
  confidence: 'high', observedAt: NOW - 86400000,
  recordedAt: NOW - 86400000, expiresAt: NOW + 6 * 86400000,
  confirmation: 'confirmed'}]}
const dir = () => mkdtempSync(join(tmpdir(), 'basket-mem-next-'))

test('session mode: zero files, default no writes, separate grants', () => {
  const d = dir()
  const s = createSessionStore({household: 'hh-a', now})
  assert.throws(() => s.write('profile', profile), /scope_not_granted/)
  s.grant('profile'); s.write('profile', profile)
  assert.throws(() => s.write('stock', stock), /scope_not_granted/)
  assert.throws(() => s.read('stock'), /scope_not_granted/)
  assert.equal(s.read('profile').staples.length, 2)
  assert.deepEqual(readdirSync(d), [])
  assert.equal(s.status().may_pay, false)
})

test('local: profile-only and stock-only, restart, two households', () => {
  const d1 = dir(), d2 = dir()
  let a = createLocalStore({dir: d1, household: 'hh-a', now})
  assert.deepEqual(readdirSync(d1), []) // default: no writes
  a.grant('profile'); a.write('profile', profile)
  assert.throws(() => a.write('stock', stock), /scope_not_granted/)
  a = createLocalStore({dir: d1, household: 'hh-a', now}) // restart
  assert.equal(a.read('profile').neverBuy[0], 'soap')
  const b = createLocalStore({dir: d2, household: 'hh-b', now})
  b.grant('stock'); b.write('stock', stock)
  assert.throws(() => b.read('profile'), /scope_not_granted/)
  assert.equal(b.read('stock').observations[0].itemId, 'rice')
  // Wrong household on same files is unreadable, never reset.
  const wrong = createLocalStore({dir: d1, household: 'hh-b', now})
  assert.equal(wrong.status().state, 'unreadable')
  assert.throws(() => wrong.grant('stock'), /unreadable_pack/)
})

test('owner edits, contributor attempts, injected authority rejected', () => {
  const s = createSessionStore({household: 'hh-a', now})
  s.grant('profile'); s.grant('stock')
  const c = createSessionStore({household: 'hh-a', actorRole: 'contributor', now})
  assert.throws(() => c.grant('profile'), /unauthorised/)
  assert.throws(() => c.write('profile', profile), /unauthorised/)
  assert.throws(() => s.write('profile', {...profile, approval: true}),
    /unknown_field|injected/)
  assert.throws(() => s.write('stock', {observations: [
    {...stock.observations[0], role: 'owner'}]}), /unknown_observation|injected/)
  assert.throws(() => s.write('stock', {observations: [
    {...stock.observations[0], observedAt: NOW + 1}]}), /future_timestamp/)
  assert.throws(() => s.write('profile', {staples: [], neverBuy: [],
    allergy: 'nuts'}), /unknown_field|injected/)
  const edited = s.write('profile', {staples: profile.staples, neverBuy: []})
  assert.match(edited.reason, /owner confirmed/)
})

test('corrupt and interrupted writes preserve last valid state', () => {
  const d = dir()
  const s = createLocalStore({dir: d, household: 'hh-a', now})
  s.grant('profile'); s.write('profile', profile)
  const before = readFileSync(join(d, 'pack.json'), 'utf8')
  const failing = createLocalStore({dir: d, household: 'hh-a', now,
    failBeforeRename: true})
  assert.throws(() => failing.write('profile',
    {staples: [], neverBuy: []}), /interrupted_write/)
  assert.equal(readFileSync(join(d, 'pack.json'), 'utf8'), before)
  writeFileSync(join(d, 'pack.json'), '{corrupt')
  const corrupt = createLocalStore({dir: d, household: 'hh-a', now})
  assert.equal(corrupt.status().state, 'unreadable')
  assert.throws(() => corrupt.write('profile', profile), /unreadable_pack/)
  assert.equal(readFileSync(join(d, 'pack.json'), 'utf8'), '{corrupt')
})

test('concurrent revisions: stale writer rejected', () => {
  const d = dir()
  const a = createLocalStore({dir: d, household: 'hh-a', now})
  a.grant('profile')
  const b = createLocalStore({dir: d, household: 'hh-a', now})
  a.write('profile', profile)
  assert.throws(() => b.write('profile', {staples: [], neverBuy: []}),
    /stale_revision/)
  assert.throws(() => a.write('profile', profile, {expectedRevision: 99}),
    /stale_revision/)
})

test('revoke stops use, forget scoped, regrant, stale restore blocked', () => {
  const d = dir()
  let s = createLocalStore({dir: d, household: 'hh-a', now})
  s.grant('profile'); s.grant('stock')
  s.write('profile', profile); s.write('stock', stock)
  const oldExport = s.export()
  assert.ok(!oldExport.includes('authority') && !oldExport.includes('grants'))
  s.revoke('stock')
  assert.throws(() => s.read('stock'), /scope_not_granted/)
  assert.throws(() => s.write('stock', stock), /scope_not_granted/)
  assert.ok(!JSON.parse(s.export()).records.stock)
  s.grant('stock'); assert.equal(s.read('stock').observations.length, 1)
  s.forget('stock')
  assert.equal(s.read('profile').staples.length, 2) // unrelated preserved
  assert.throws(() => s.read('stock'), /scope_not_granted/)
  // Fresh process on original device: old generation blocked.
  s = createLocalStore({dir: d, household: 'hh-a', now})
  s.grant('stock')
  assert.throws(() => s.import(oldExport), /forgotten_generation|import_conflict/)
  // Regrant + fresh write works at new generation.
  s.write('stock', stock)
  assert.equal(s.read('stock').observations.length, 1)
})

test('import: no inherited authority, wrong household/version/may_pay', () => {
  const src = createSessionStore({household: 'hh-a', now})
  src.grant('profile'); src.write('profile', profile)
  const bytes = src.export()
  const dst = createSessionStore({household: 'hh-a', now})
  assert.throws(() => dst.import(bytes), /scope_not_granted/) // grant not imported
  dst.grant('profile'); dst.import(bytes)
  assert.equal(dst.read('profile').staples.length, 2)
  for (const patch of [{household: 'hh-b'}, {may_pay: true},
      {schema: 'future'}, {approval: true}, {grants: ['stock']}]) {
    const t = createSessionStore({household: 'hh-a', now})
    t.grant('profile')
    assert.throws(() => t.import(JSON.stringify(
      {...JSON.parse(bytes), ...patch})))
  }
})

test('grouped review example: Rice yes, milk unsure, tea omitted', () => {
  const review = exampleReview(NOW)
  assert.deepEqual(review.groups,
    {fresh: ['rice'], stale: ['milk'], conflicting: ['tea']})
  assert.match(review.prompt, /keep anything you leave unanswered/)
  const {answers} = parseGroupedReply('Rice yes, milk unsure', review)
  const out = applyGroupedReview(review, {answers}, {now: NOW})
  assert.deepEqual(out.lines.map(l => [l.id, l.action]),
    [['rice', 'covered'], ['milk', 'keep'], ['tea', 'keep']])
  assert.equal(out.approval, null); assert.equal(out.may_pay, false)
})

test('grouped review negatives: silence, bare yes, conflict, replay, expiry', () => {
  for (const reply of [{answers: {}}, {answers: {rice: 'maybe'}},
      {keepAll: true}]) {
    const out = applyGroupedReview(exampleReview(NOW), reply, {now: NOW})
    assert.ok(out.lines.every(l => l.action === 'keep'))
  }
  const bare = parseGroupedReply('yes', exampleReview(NOW))
  assert.equal(bare.ambiguous, true)
  const conflict = applyGroupedReview(exampleReview(NOW),
    {answerSets: [{rice: 'confirm'}, {rice: 'keep'}]}, {now: NOW})
  assert.equal(conflict.lines[0].action, 'keep')
  const r = exampleReview(NOW)
  applyGroupedReview(r, {answers: {rice: 'confirm'}}, {now: NOW})
  assert.throws(() => applyGroupedReview(r,
    {answers: {rice: 'confirm'}}, {now: NOW}), /replayed_reply/)
  const expired = applyGroupedReview(exampleReview(NOW),
    {answers: {rice: 'confirm'}}, {now: NOW + 8 * 86400000})
  assert.equal(expired.lines[0].action, 'keep')
  assert.throws(() => applyGroupedReview(exampleReview(NOW),
    {answers: {}}, {household: 'other', now: NOW}), /invalidated_household/)
  assert.throws(() => applyGroupedReview(exampleReview(NOW),
    {answers: {}}, {revision: 99, now: NOW}), /invalidated_revision/)
})

test('grouped review: stale evidence alone cannot skip; owner confirm now can, conflict cannot', () => {
  const staleYes = applyGroupedReview(exampleReview(NOW),
    {answers: {milk: 'confirm', tea: 'confirm'}}, {now: NOW})
  assert.deepEqual(staleYes.lines.map(l => l.action),
    ['keep', 'covered', 'keep'])
  const corrected = applyGroupedReview(exampleReview(NOW),
    {answers: {milk: {action: 'correction', qty: 1, pack: '2L'},
      tea: {action: 'correction', qty: 0, pack: '80'}}}, {now: NOW})
  assert.deepEqual(corrected.lines.map(l => l.action),
    ['keep', 'covered', 'keep'])
  const empty = buildGroupedReview({household: 'hh-a', listItems: [],
    observations: [], now: NOW})
  assert.equal(empty.prompt, null); assert.deepEqual(empty.items, [])
  const excl = buildGroupedReview({household: 'hh-a', now: NOW,
    profile: {neverBuy: ['soap']},
    listItems: [{id: 'soap', pack: 'unit', qty: 1}],
    observations: [{itemId: 'soap', pack: 'unit', qty: 1,
      qtyBasis: 'counted', source: 'note', location: 'pantry',
      confidence: 'high', observedAt: NOW, recordedAt: NOW,
      expiresAt: NOW + 86400000, confirmation: 'confirmed'}]})
  assert.deepEqual(excl.items, [])
  assert.equal(excl.excluded[0].reason, 'excluded_never_buy')
  assert.ok(!existsSync(join(dir(), 'pack.json')))
})
