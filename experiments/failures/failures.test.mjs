import test from 'node:test'
import assert from 'node:assert/strict'
import { compareShop, createOpenItems, refundPack, arrivalCheck, learnFromFailures } from './failures.mjs'

const approved = { totalCents: 8420, lines: [
  { key: 'coffee', label: 'Coffee', qty: 1, size: '250g', held: true },
  { key: 'eggs', label: 'Eggs', qty: 1, size: '12' },
  { key: 'bars', label: 'Bars', qty: 1, size: '6pk', dietLinked: true },
  { key: 'milk', label: 'Milk', qty: 1, size: '2L' },
]}

test('FAIL-01 one grouped exception: missing+discount+substitution', () => {
  const r = compareShop({ approved,
    shopSays: { chargedCents: 8960, discountExpectedCents: 500, discountAppliedCents: 0,
      lines: [{ key: 'eggs', label: 'Eggs', qty: 1, size: '12' },
              { key: 'bars', label: 'Other bars', qty: 1, size: '6pk' },
              { key: 'milk', label: 'Milk', qty: 1, size: '2L' }] },
    arrived: { lines: [{ key: 'bars', qty: 1 }, { key: 'milk', qty: 1 }] } })
  assert.equal(r.exception.count, 3) // diet sub, missing eggs, money
  assert.equal(r.exception.issues[0].kind, 'diet_substitution')
  assert.equal(r.fullyCovered, false)
  assert.ok(r.uncovered.some((u) => u.key === 'coffee'))
  assert.equal(r.silenceAuthorises, false)
})
test('FAIL-02 held coffee stays uncovered, never auto-filled', () => {
  const r = compareShop({ approved, shopSays: { chargedCents: 8420, lines: approved.lines.filter(l=>!l.held) },
    arrived: { lines: [{key:'eggs',qty:1},{key:'bars',qty:1},{key:'milk',qty:1}] } })
  assert.ok(r.uncovered.some((u) => u.key === 'coffee' && u.reason === 'left to you'))
})
test('FAIL-02 diet substitution never auto-accepts', () => {
  const r = compareShop({ approved, shopSays: { chargedCents: 8420, lines: [
    {key:'eggs',label:'Eggs',qty:1,size:'12'},{key:'bars',label:'X',qty:1,size:'6pk'},{key:'milk',label:'Milk',qty:1,size:'2L'}] } })
  assert.equal(r.exception.issues.find(i=>i.kind==='diet_substitution').autoAccept, false)
})
test('unknown stays unknown, never fully covered', () => {
  const r = compareShop({ approved })
  assert.ok(r.unknown.length >= 2); assert.equal(r.fullyCovered, false)
})
test('FAIL-03 refund pack draft only, no promise', () => {
  const p = refundPack({ approved, chargedCents: 8960, missing: ['Eggs'] })
  assert.equal(p.sent, false); assert.equal(p.refundPromised, false)
  assert.equal(p.sendRequiresExactApproval, true)
})
test('FAIL-05 open items close only by evidence/word', () => {
  const o = createOpenItems(); o.add({ kind: 'refund_expected', label: 'Eggs', cents: 349, since: '2026-12-29' })
  assert.equal(o.close('Eggs', 'timeout'), false); assert.equal(o.list().length, 1)
  assert.equal(o.close('Eggs', 'evidence'), true)
})
test('FAIL-04 arrival check grouped', () => {
  assert.equal(arrivalCheck('all_fine').confirmed, true)
})
test('FAIL-06 learn proposals consent, own misses counted', () => {
  const r = learnFromFailures([{kind:'unavailable',key:'coffee'},{kind:'unavailable',key:'coffee'},{kind:'basket_miss',key:'milk'}])
  assert.equal(r.proposals[0].requiresConsent, true); assert.equal(r.basketMisses, 1)
})
