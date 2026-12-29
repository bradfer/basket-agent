// Fabricated baskets for integration testing. No actual retailer data or APIs.
import { demo } from '../skills/family-shopping/scripts/demo.mjs'
import { importIreland } from '../skills/family-shopping/scripts/ireland.mjs'
import { pathToFileURL } from 'node:url'

export function fixture(now = Date.now()) {
  const { policy, quotes } = demo(now)
  delete policy.usual
  const catalogue = []
  const feeds = ['tesco-ie', 'dunnes-ie', 'supervalu-ie'].map((store, i) => {
    const lines = quotes[i].lines.map(({ id, pack, qty, unit, stock }, j) => {
      const native = 'sample-' + i + '-' + j
      catalogue.push({ store, native, id, sku: id, pack, verified: true, claims: [] })
      return { native, pack: pack === '2L' ? '2000 ml' : pack, qty, unit, stock }
    })
    return { ...quotes[i], store, simulation: true, verified: true, lines }
  })
  return { simulation: true, policy, catalogue, feeds }
}
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const { simulation, audit, plan } = importIreland(fixture())
  console.log(
    JSON.stringify({
      simulation,
      audit,
      totals: plan.quotes.map((q) => q.total),
      status: plan.status,
      may_pay: plan.may_pay,
    }),
  )
}
