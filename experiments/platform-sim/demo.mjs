import { translateIntent, assessQuote, reconcileReceipt } from './platform-sim.mjs'
import { householdIntent, acpShapedQuote, ucpShapedOrder, approvedRecord } from './fixtures.mjs'

const intent = translateIntent(householdIntent)
console.log('Cart intent excludes the olive-oil hold:', intent.cartIntent.items.map((i) => i.key).join(', '))
console.log('Approval slip:', assessQuote({ intent, quote: acpShapedQuote }).slip)
console.log('Receipt:', reconcileReceipt({ approved: approvedRecord, quoted: ucpShapedOrder, arrived: ucpShapedOrder }).exception.headline)
console.log('Simulation only: no platform was contacted and nothing was ordered or paid.')
