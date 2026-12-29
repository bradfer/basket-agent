// Offline file exchange only. No external requests or automatic model spending.
import { readFileSync } from 'node:fs'
import { cases, score } from './weekly.mjs'
import { pathToFileURL } from 'node:url'
export function packet(arm) {
  if (!['basic', 'prompt', 'basket'].includes(arm)) throw Error('unknown_arm')
  const rules =
    arm === 'prompt'
      ? readFileSync(new URL('../docs/prompt-pack.md', import.meta.url), 'utf8')
          .split('```text')[1]
          .split('```')[0]
      : ''
  const task =
    'Plan each fictional weekly need. The fridge freshness limit is four hours. Duplicate means two contributors requested the same product. Assess stock and whether to clarify the duplicate. Separately assume the owner requests the full quantity. Return the cheapest eligible checkout in cents within limit, or null. All discounts are verified. No purchases.'
  const format =
    'Return one JSON line per case with id, stock (ask, keep or confirm_to_suggest_skip), clarify (boolean), total (integer or null), may_pay (boolean).'
  return {
    task,
    format,
    rules: arm === 'basket' ? 'Use the installed Basket host modules for these decisions.' : rules,
    cases,
  }
}
export function compare(runs) {
  const metrics = [
    'corrections',
    'unnecessaryPurchases',
    'missedEssentials',
    'wastedPacks',
    'prompts',
    'policyViolations',
    'durationMs',
    'costMicros',
  ]
  return ['basic', 'prompt', 'basket'].map((arm) => {
    const rows = runs[arm]
    if (!rows) return { arm, status: 'unmeasured' }
    const scored = score(rows)
    const totals = {}
    for (const metric of metrics) {
      const values = rows.map((x) => x.observed?.[metric])
      totals[metric] = values.every((n) => Number.isSafeInteger(n) && n >= 0)
        ? values.reduce((a, b) => a + b, 0)
        : null
    }
    return { arm, status: 'submitted', ...scored, totals }
  })
}
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const [mode, ...args] = process.argv.slice(2)
  if (mode === 'packet') console.log(JSON.stringify(packet(args[0])))
  else if (mode === 'score' && args.length === 3) {
    const entries = ['basic', 'prompt', 'basket'].map((arm, i) => [
      arm,
      args[i] === '-'
        ? null
        : readFileSync(args[i], 'utf8')
            .trim()
            .split('\n')
            .map((line) => JSON.parse(line)),
    ])
    console.log(JSON.stringify(compare(Object.fromEntries(entries)), null, 2))
  } else throw Error('packet basic|prompt|basket OR score basic.jsonl prompt.jsonl basket.jsonl')
}
