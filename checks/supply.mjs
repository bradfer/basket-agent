import { pilot } from './node_modules/@bradfer/basket-agent/examples/supply.mjs'
import { connect } from '@bradfer/basket-agent/supply'
import assert from 'node:assert/strict'
const { config, request, transport, feeds } = pilot()
const run = connect(config, transport)
const r = await run(request)
assert.equal(r.mappings.length, 48)
assert.equal(r.report.switchingEstimate, 329)
feeds[0].lines[0].stock = false
assert.equal((await run(request)).report.switchingEstimate, 0)
feeds.forEach((f) => (f.evidence = 'guide'))
assert.equal((await run(request)).status, 'blocked')
console.log('PASS: 48 simulated mappings, three snapshot gateways, loss of stock, guide refusal')
