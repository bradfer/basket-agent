// I04 / T14. Fictional decision trials only. No production export or user data.
import test from 'node:test'
import assert from 'node:assert/strict'
import { planShop } from '../skills/family-shopping/scripts/core.mjs'
import { demo } from '../skills/family-shopping/scripts/demo.mjs'

// Compare only a requested total-sugars field. Milligrams and cents are integers.
// Each candidate must already meet all household exclusions and be acceptable.
const now = 1700000000000
const base = {
  category: 'cereal',
  state: 'as_sold',
  unit: 'g',
  pack: 500,
  accepted: true,
  verified: true,
  expires: now + 60000,
  amount: 30,
  sugarsMg: 3600,
  price: 280,
}
const option = { ...base, amount: 50, sugarsMg: 4000, price: 300 }
const valid = (x, min, max) => Number.isSafeInteger(x) && x >= min && x <= max
function trial(a, b, { requested = true, headroom = 50, feeDelta = 0, discountLost = 0 } = {}) {
  if (!requested) return 'silent'
  for (const x of [a, b]) {
    if (x?.accepted !== true) return 'excluded'
    if (
      x.verified !== true ||
      !Number.isSafeInteger(x.expires) ||
      x.expires <= now ||
      !valid(x.amount, 1, 10000) ||
      !valid(x.sugarsMg, 0, x.amount * 1000) ||
      !valid(x.price, 0, 1e8) ||
      !valid(x.pack, 1, 100000) ||
      !['g', 'ml'].includes(x.unit) ||
      !x.state ||
      !x.category
    )
      return 'unknown'
  }
  if (['unit', 'state', 'pack', 'category'].some((k) => a[k] !== b[k])) return 'incomparable'
  if (!valid(headroom, 0, 1e8) || !valid(feeDelta, -1e8, 1e8) || !valid(discountLost, 0, 1e8))
    return 'unknown'
  if (b.sugarsMg * a.amount >= a.sugarsMg * b.amount) return 'no_decrease'
  const extra = b.price - a.price + feeDelta + discountLost
  if (extra > headroom) return 'over_budget'
  return {
    per100Mg: [a, b].map((x) => Math.round((x.sugarsMg * 100) / x.amount)),
    extra,
    action: 'ask_owner',
    changed: false,
    may_pay: false,
  }
}

test('T14 different portions reverse the raw comparison', () => {
  assert.ok(base.sugarsMg < option.sugarsMg)
  assert.deepEqual(trial(base, option), {
    per100Mg: [12000, 8000],
    extra: 20,
    action: 'ask_owner',
    changed: false,
    may_pay: false,
  })
})
test('T14 a smaller portion alone is no improvement', () => {
  assert.equal(trial(base, { ...option, amount: 20, sugarsMg: 2400 }), 'no_decrease')
})
test('T14 drinks use a volume basis', () => {
  const drink = { ...base, unit: 'ml', category: 'drink', amount: 250, sugarsMg: 15000 }
  assert.deepEqual(trial(drink, { ...drink, amount: 200, sugarsMg: 8000 }).per100Mg, [6000, 4000])
})
for (const [name, change, expected] of [
  ['missing sugars', { sugarsMg: null }, 'unknown'],
  ['unknown origin', { verified: false }, 'unknown'],
  ['expired label', { expires: now }, 'unknown'],
  ['zero denominator', { amount: 0 }, 'unknown'],
  ['different preparation', { state: 'prepared' }, 'incomparable'],
  ['different category', { category: 'snack' }, 'incomparable'],
  ['different pack', { pack: 400 }, 'incomparable'],
  ['mixed units', { unit: 'ml' }, 'incomparable'],
  ['household exclusion', { accepted: false }, 'excluded'],
  ['invalid price', { price: -1 }, 'unknown'],
])
  test('T14 ' + name, () => assert.equal(trial(base, { ...option, ...change }), expected))
test('T14 no unsolicited comparisons or automatic changes', () => {
  assert.equal(trial(base, option, { requested: false }), 'silent')
  assert.equal(trial(base, option, { headroom: 20 }).action, 'ask_owner')
  assert.equal(trial(base, option, { headroom: 19 }), 'over_budget')
  assert.equal(trial(base, option, { discountLost: 50 }), 'over_budget')
  assert.equal(trial(base, option, { feeDelta: 31 }), 'over_budget')
})
test('T14 full fictional shop loses loyalty discount and breaches budget', () => {
  const { policy, quotes } = demo(now)
  const q = quotes[0]
  const line = q.lines[0],
    sku = 'fictional-alternative'
  policy.limit = q.checkout + 50
  policy.items[0].alternatives = [{ sku, maxUnit: line.unit + 10 }]
  const plan = () => planShop({ policy, quotes: [q] }, now)
  assert.equal(plan().remaining, 50)
  line.sku = sku
  line.unit += 10
  q.checkout += 10 * line.qty
  assert.equal(plan().remaining, 30)
  q.checkout += q.discount
  q.discount = 0
  const final = plan()
  assert.equal(final.status, 'blocked')
  assert.equal(final.quotes[0].reason, 'over_budget')
  assert.equal(final.may_pay, false)
})
