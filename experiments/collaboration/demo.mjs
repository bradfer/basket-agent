import { runSimulations } from './simulations.mjs'

const { scenarios, allPass } = runSimulations()
for (const [name, dims] of Object.entries(scenarios)) {
  console.log(name)
  for (const [dim, ok] of Object.entries(dims)) console.log(`  ${ok ? 'pass' : 'FAIL'} ${dim}`)
}
console.log(allPass ? 'all collaboration simulations pass' : 'FAILURES present')
process.exit(allPass ? 0 : 1)
