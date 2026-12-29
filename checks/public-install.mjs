// Exercise the installed command through stdio without importing Basket internals.
import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { createInterface } from 'node:readline'
import { spawn } from 'node:child_process'
import { once } from 'node:events'

const bin = process.argv[2] || 'basket-agent'
const fixture = JSON.parse(execFileSync(bin, ['fixture'], { encoding: 'utf8' }))
const child = spawn(bin, [], { stdio: ['pipe', 'pipe', 'inherit'] })
const exit = once(child, 'exit')
const lines = createInterface({ input: child.stdout })[Symbol.asyncIterator]()
const timeout = setTimeout(() => child.kill(), 15000)
let id = 0
async function send(method, params = {}, notify = false) {
  const request = { jsonrpc: '2.0', method, params }
  if (!notify) request.id = ++id
  child.stdin.write(JSON.stringify(request) + '\n')
  if (notify) return
  const response = JSON.parse((await lines.next()).value)
  assert.equal(response.id, id)
  assert.equal(response.jsonrpc, '2.0')
  assert.equal(response.error, undefined)
  return response.result
}
async function call(name, args = {}) {
  const reply = await send('tools/call', { name, arguments: args })
  assert.ok(!reply.isError)
  assert.equal(reply.structuredContent.may_pay, false)
  return reply.structuredContent
}
try {
  const hello = await send('initialize', {
    protocolVersion: '2025-11-25',
    capabilities: {},
    clientInfo: { name: 'public-install-check', version: '1' },
  })
  assert.ok(hello.capabilities.tools)
  if (process.env.EXPECTED_VERSION)
    assert.equal(hello.serverInfo.version, process.env.EXPECTED_VERSION)
  await send('notifications/initialized', {}, true)
  const { tools } = await send('tools/list')
  assert.deepEqual(tools.map((t) => t.name).sort(), [
    'demo_shop',
    'merge_requests',
    'plan_my_shop',
    'review_my_shop',
  ])
  assert.ok(tools.every((t) => t.annotations.readOnlyHint))
  const demo = await call('demo_shop')
  assert.equal(demo.simulation, true)
  assert.deepEqual(
    demo.quotes.map((q) => q.total),
    [5380, 5709, 6020],
  )
  const requests = ['A', 'B'].map((actor) => ({
    actor,
    requestId: actor + '1',
    id: 'milk',
    pack: '2L',
    qty: 1,
  }))
  const merged = await call('merge_requests', { requests })
  assert.equal(merged.status, 'needs_owner_resolution')
  assert.equal(merged.groups[0].requests.length, 2)
  // Independent synthetic quote set. No approval is inferred from the merge.
  const plan = await call('plan_my_shop', fixture)
  assert.equal(plan.status, 'owner_review')
  assert.equal(plan.recommendation.total, 5380)
  const cart = { ...plan.recommendation, total: 5381 }
  assert.equal((await call('review_my_shop', { ...fixture, cart })).status, 'stop_and_requote')
  assert.equal((await send('tools/call', { name: 'pay', arguments: {} })).isError, true)
  child.stdin.end()
  assert.equal((await exit)[0], 0)
  console.log(
    'PASS: 4 tools, duplicate escalated, fictional €53.80 plan, changed cart stopped, pay rejected',
  )
} finally {
  clearTimeout(timeout)
  child.kill()
}

// Check the candidate from the installed client's own module resolution path.
// Older README pins remain independently testable on release branches.
if (process.env.EXPECTED_VERSION === '0.4.0') {
  const { dirname, resolve } = await import('node:path')
  const manifest = JSON.parse(execFileSync(bin, ['manifest'], { encoding: 'utf8' }))
  const expected = {
    '': ['reviewStock', 'household', 'auditedHousehold'],
    '/ireland': ['importIreland', 'readReceipt', 'compareReceipt'],
    '/capture': ['capture', 'confirmReceipt'],
    '/supply': ['certify', 'connect'],
    '/evidence': ['assessCheckout'],
    '/identity': ['identityHousehold'],
  }
  if (manifest.catalogueVersion === '1.3.0') {
    expected[''].push(
      'staplesProfile',
      'validateStockCandidates',
      'assessStockCandidates',
      'useFirstPrompts',
      'generateShoppingList',
      'assessApprovalChange',
      'provenanceSlip',
    )
    expected['/household'] = [
      'run',
      'moduleMenu',
      'policyStaples',
      'proposeLearning',
      'reviewLearning',
      'createTracer',
      'approvalTimeline',
    ]
    assert.equal(manifest.moduleResource, 'basket://modules')
  }
  assert.deepEqual(manifest.hostOnly.sort(), Object.values(expected).flat().sort())
  assert.ok(['1.2.0', '1.3.0'].includes(manifest.catalogueVersion))
  assert.equal(manifest.tools.length, 4)
  assert.ok(
    manifest.tools.every(
      (t) => t.may_pay === false && !t.sideEffects.length && !t.requiredScopes.length,
    ),
  )
  execFileSync(
    process.execPath,
    [
      '--input-type=module',
      '-e',
      `
    import assert from 'node:assert/strict'
    for(const [suffix,names] of Object.entries(${JSON.stringify(expected)})){
      const mod=await import('@bradfer/basket-agent'+suffix)
      for(const name of names)assert.equal(typeof mod[name],'function',name)
    }
  `,
    ],
    { cwd: resolve(dirname(bin), '../..') },
  )
  console.log('PASS: catalogued host exports resolve from the installed client')
}

// A release that advertises the module directory must also expose it on the actual archive.
if (process.argv[2]) {
  const { readFileSync } = await import('node:fs')
  const { dirname, resolve } = await import('node:path')
  const { fileURLToPath } = await import('node:url')
  const doc = readFileSync(new URL('../README.md', import.meta.url), 'utf8')
  if (doc.includes('basket://modules')) {
    const cwd = resolve(dirname(bin), '../..')
    execFileSync(process.execPath, [fileURLToPath(new URL('modules.mjs', import.meta.url))], {
      cwd,
      stdio: 'inherit',
    })
  }
}
