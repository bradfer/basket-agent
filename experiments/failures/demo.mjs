import { compareShop } from './failures.mjs'
const r = compareShop({
  approved: { totalCents: 8420, lines: [
    { key: 'coffee', label: 'Coffee', qty: 1, size: '250g', held: true },
    { key: 'eggs', label: 'Eggs', qty: 1, size: '12' }] },
  shopSays: { chargedCents: 8960, discountExpectedCents: 500, discountAppliedCents: 0,
    lines: [{ key: 'eggs', label: 'Eggs', qty: 1, size: '12' }] },
  arrived: { lines: [] },
})
console.log(r.exception.headline)
for (const i of r.exception.issues) console.log('-', i.say)
console.log('Uncovered:', r.uncovered.map((u) => u.label).join(', '))
