import test from 'node:test'
import assert from 'node:assert/strict'
import { auditedHousehold, planShop } from '@bradfer/basket-agent'
import { demo } from '../skills/family-shopping/scripts/demo.mjs'
const now = 1700000000000
const data = demo(now),
  cart = planShop(data, now).recommendation
const approve = { type: 'approve', key: 'private-key', revision: 1, cart, quotes: data.quotes }
const runId = 'trial-001'
const create = (append) =>
  auditedHousehold(data.policy, { sensitive: 'owner', visitor: 'contributor' }, { runId, append })
test('private journal records denial, retry, revocation and stopped handoff', () => {
  const events = []
  const h = create((e) => {
    events.push(e)
    return true
  })
  assert.throws(() => h.dispatch('visitor', approve, now), /owner_only/)
  h.dispatch('sensitive', approve, now)
  h.dispatch('sensitive', approve, now)
  h.dispatch('sensitive', { type: 'revoke', revision: 2, key: 'r' }, now)
  assert.equal(h.consume(cart, now).matched, false)
  assert.deepEqual(
    events.map((e) => [e.sequence, e.outcome, e.after]),
    [
      [1, 'denied', 1],
      [2, 'accepted', 2],
      [3, 'retry', 2],
      [4, 'accepted', 3],
      [5, 'stopped', 4],
    ],
  )
  assert.ok(events.every((e) => Object.isFrozen(e) && e.may_pay === false))
  assert.doesNotMatch(
    JSON.stringify(events),
    /sensitive|visitor|private-key|whole-milk|Oak|fixture|5380/,
  )
})
test('unknown actor and action cannot inject audit fields', () => {
  const events = []
  const h = create((e) => {
    events.push(e)
    return true
  })
  assert.throws(() => h.dispatch('user-email', { type: 'secret' }, now), /access_denied/)
  assert.equal(events[0].participant, 'unknown')
  assert.equal(events[0].operation, 'unknown')
  assert.throws(() => h.dispatch(['sensitive'], approve, now), /access_denied/)
})
for (const [name, sink] of Object.entries({
  lost: () => false,
  throwing: () => {
    throw Error('secret')
  },
  async: async () => true,
})) {
  test('quarantine after ' + name + ' journal acknowledgement', () => {
    const h = create(sink)
    assert.throws(() => h.dispatch('sensitive', approve, now), /journal_unavailable/)
    assert.throws(() => h.read(), /journal_unavailable/)
    assert.throws(() => h.consume(cart, now), /journal_unavailable/)
  })
}
test('journal cannot re-enter the coordinator and matching handoff can only happen once', () => {
  const events = []
  const h = create((e) => {
    assert.throws(() => h.read(), /journal_busy/)
    events.push(e)
    return true
  })
  h.dispatch('sensitive', approve, now)
  assert.deepEqual(h.consume(cart, now), { matched: true, may_pay: false })
  assert.equal(h.consume(cart, now).matched, false)
  assert.deepEqual(
    events.map((e) => e.outcome),
    ['accepted', 'matched', 'stopped'],
  )
})
import { mkdtempSync, statSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { openPilot } from '../examples/private-journal.mjs'
test('private file persists redacted decisions and rejects writes after close', () => {
  const dir = mkdtempSync(join(tmpdir(), 'basket-test-'))
  try {
    const { room, file, close } = openPilot(dir, data.policy, { sensitive: 'owner' })
    try {
      room.dispatch('sensitive', approve, now)
      room.consume(cart, now)
    } finally {
      close()
    }
    const rows = readFileSync(file, 'utf8')
      .trim()
      .split('\n')
      .map((x) => JSON.parse(x))
    assert.deepEqual(
      rows.map((x) => x.outcome),
      ['accepted', 'matched'],
    )
    if (process.platform !== 'win32') assert.equal(statSync(file).mode & 0o077, 0)
    assert.throws(() => room.consume(cart, now), /journal_unavailable/)
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
})

test('a second owner must revoke and re-quote before replacing a cart', () => {
  const traces = []
  const h = auditedHousehold(data.policy, { a: 'owner', b: 'owner' }, {
    runId,
    append: () => true,
    onTrace: (e) => traces.push(e),
  })
  function replacement(revision) {
    const policy = { ...data.policy, revision }
    const quotes = data.quotes.map((q) => ({
      ...q, revision, fees: q.fees + 1, checkout: q.checkout + 1,
    }))
    const next = planShop({ policy, quotes }, now).recommendation
    assert.equal(next.total, cart.total + 1)
    return { ...approve, revision, quotes, cart: next, key: 'second' }
  }
  const stale = replacement(1)
  assert.equal(h.dispatch('a', approve, now).revision, 2)
  assert.throws(() => h.dispatch('b', stale, now), /stale_revision/)
  assert.throws(() => h.dispatch('b', replacement(2), now), /approval_active/)
  assert.deepEqual(h.read().approval, cart)
  h.dispatch('b', { type: 'revoke', key: 'withdraw', revision: 2 }, now)
  const fresh = replacement(3)
  h.dispatch('b', fresh, now)
  assert.equal(h.dispatch('a', approve, now).replayed, true)
  assert.deepEqual(h.read().approval, fresh.cart)
  assert.equal(h.consume(fresh.cart, now).matched, true)
  assert.equal(h.consume(fresh.cart, now).matched, false)
  assert.deepEqual(traces.map((e) => e.type), [
    'run.started', 'approval.granted', 'approval.denied', 'approval.denied',
    'approval.revoked', 'approval.granted',
  ])
  assert.doesNotMatch(JSON.stringify(traces), /private-key|whole-milk|Oak|fixture/)
})

test('no approval trace when the journal rejects a write', () => {
  const traces = []
  const h = auditedHousehold(data.policy, { a: 'owner' }, {
    runId, append: () => false, onTrace: (e) => traces.push(e),
  })
  assert.throws(() => h.dispatch('a', approve, now), /journal_unavailable/)
  assert.deepEqual(traces, [])
})
