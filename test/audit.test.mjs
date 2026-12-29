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
  h.dispatch('sensitive', { type: 'revoke', revision: 1, key: 'r' }, now)
  assert.equal(h.consume(cart, now).matched, false)
  assert.deepEqual(
    events.map((e) => [e.sequence, e.outcome, e.after]),
    [
      [1, 'denied', 1],
      [2, 'accepted', 1],
      [3, 'retry', 1],
      [4, 'accepted', 2],
      [5, 'stopped', 3],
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
