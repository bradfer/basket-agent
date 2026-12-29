#!/usr/bin/env node
import { compareReceipt, readReceipt } from '../skills/family-shopping/scripts/ireland.mjs'
import { sample } from '../examples/receipt.mjs'
const args = process.argv.slice(2)
try {
  let input
  if (args.length === 1 && args[0] === '--demo') input = sample()
  else if (args.length === 1 && args[0] === '--sample-input') {
    console.log(JSON.stringify(sample()))
    process.exit(0)
  } else if (args.length === 1 && ['--stdin', '--receipt'].includes(args[0])) {
    const chunks = []
    let length = 0
    for await (const chunk of process.stdin) {
      length += chunk.length
      if (length > 4000000) throw Error('too_large')
      chunks.push(chunk)
    }
    const raw = Buffer.concat(chunks).toString('utf8')
    if (args[0] === '--receipt') {
      const { store, simulation, currency, at, goods, fees, discount, paid, lines } =
        readReceipt(raw)
      console.log(
        JSON.stringify({
          status: 'reconciled',
          simulation,
          currency,
          store,
          at,
          goods,
          fees,
          discount,
          paid,
          lineCount: lines.length,
          switchingEstimate: null,
          realisedSavings: null,
          may_pay: false,
        }),
      )
      process.exitCode = 0
    } else input = JSON.parse(raw)
  } else {
    console.error('Usage: basket-compare --demo | --sample-input | --receipt | --stdin')
    process.exit(2)
  }
  if (args[0] !== '--receipt') {
    const result = compareReceipt(input.receipt, input.batch)
    console.log(JSON.stringify(result))
    if (result.status === 'withheld') process.exitCode = 3
  }
} catch (error) {
  const safe = [
    'invalid_receipt',
    'invalid_header',
    'invalid_date',
    'invalid_number',
    'invalid_summary',
    'invalid_line',
    'unreconciled_payment',
    'receipt_context_mismatch',
    'invalid_catalogue',
    'unverified_mapping',
    'ambiguous_mapping',
    'invalid_input',
    'invalid_feeds',
    'invalid_source',
    'duplicate_source',
    'invalid_pack',
    'too_large',
  ]
  console.error(
    JSON.stringify({
      status: 'rejected',
      reason: safe.includes(error.message) ? error.message : 'invalid_input',
      may_pay: false,
    }),
  )
  process.exitCode = 2
}
