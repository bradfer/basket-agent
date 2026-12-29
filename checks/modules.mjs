// Second client, driven by MCP resources first. Synthetic, no model, no credentials.
import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { createRequire } from 'node:module'
import { pathToFileURL } from 'node:url'
import { resolve } from 'node:path'
const resolveClient = createRequire(resolve('independent-client.mjs'))
const loadClient = (name) => import(pathToFileURL(resolveClient.resolve(name)))
const bin = './node_modules/.bin/basket-agent'
const requests = [
  ['initialize', { protocolVersion: '2025-11-25' }],
  ['resources/list'],
  ['resources/read', { uri: 'basket://modules' }],
  ['resources/read', { uri: 'file:///private' }],
  ['tools/list'],
]
const input =
  requests
    .map(([method, params], id) => JSON.stringify({ jsonrpc: '2.0', id, method, params }))
    .join('\n') + '\n'
const [init, list, read, denied, tools] = execFileSync(bin, ['mcp'], { input, encoding: 'utf8' })
  .trim()
  .split('\n')
  .map((x) => JSON.parse(x))
assert.ok(init.result.capabilities.resources)
assert.equal(list.result.resources[0].uri, 'basket://modules')
assert.equal(denied.error.code, -32002)
const menu = JSON.parse(read.result.contents[0].text)
assert.deepEqual(menu, JSON.parse(execFileSync(bin, ['modules'])))
assert.equal(menu.modules.length, 11)
const names = tools.result.tools.map((t) => t.name)
for (const m of menu.modules) {
  assert.ok(m.relatedTools.every((x) => names.includes(x)))
  assert.match(m.hostImport, /^@bradfer\/basket-agent(\/(household|ireland|evidence))?$/)
  const api = await loadClient(m.hostImport)
  for (const name of m.functions) assert.equal(typeof api[name], 'function')
}
const { proposeLearning } = await loadClient('@bradfer/basket-agent/household')
assert.equal(proposeLearning({ consent: false }).status, 'disabled')
console.log('PASS: installed MCP resource and CLI agree on 11 host modules, private URI denied')
const { run, approvalTimeline, reviewLearning } = await loadClient(
  '@bradfer/basket-agent/household',
)
const events = []
const plan = run('demo_shop', {}, { onTrace: (event) => events.push(event) })
assert.equal(plan.recommendation.total, 5380)
assert.ok(approvalTimeline(events).length > 0)
const policy = {
  schema: 'basket.household-policy.v1',
  version: 1,
  roles: { owner: 'a' },
  may_pay: false,
  staples: [{ item: 'milk', minimum: 1, pack: '2L' }],
  neverBuy: [],
}
const history = {
  household: 'demo',
  policy,
  consent: true,
  weeks: [1, 2, 3, 4].map((week) => ({
    week,
    household: 'demo',
    version: 1,
    lines: [{ id: 'milk', pack: '2L', short: 1, wasted: 0, confirmed: true }],
  })),
}
const [choice] = proposeLearning(history).suggestions
const decision = { actor: 'a', household: 'demo', version: 1, through: 4, accepted: true, choice }
assert.throws(() => reviewLearning(history, { ...decision, actor: 'b' }))
assert.equal(reviewLearning(history, decision).update.minimum, 2)
assert.equal(policy.staples[0].minimum, 1)
console.log('PASS: installed trace and four-week owner-only learning draft')
