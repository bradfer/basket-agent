import test from 'node:test'
import { execFileSync } from 'node:child_process'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

test('I02 offline installed package compares two stores and withholds a lone quote', (t) => {
  const dir = mkdtempSync(join(tmpdir(), 'basket-evidence-'))
  t.after(() => rmSync(dir, { recursive: true, force: true }))
  const pack = execFileSync(
    'npm',
    ['pack', '--silent', '--offline', '--ignore-scripts', '--pack-destination', dir],
    { encoding: 'utf8' },
  ).trim()
  execFileSync('npm', [
    'install',
    '--prefix',
    dir,
    '--offline',
    '--no-audit',
    '--no-fund',
    '--ignore-scripts',
    join(dir, pack),
  ])
  execFileSync(
    process.execPath,
    [
      '--input-type=module',
      '-e',
      `
    import assert from 'node:assert/strict'
    import {assessCheckout} from '@bradfer/basket-agent/evidence'
    import {pilot} from './node_modules/@bradfer/basket-agent/examples/supply.mjs'
    const now=Date.now()
    const {request,feeds}=pilot(now)
    const expected=feeds.map(x=>x.store)
    const permissions=expected.map(store=>({store,reference:'synthetic',use:'private_comparison',
      simulation:true,from:now-1000,until:now+5000,revoked:false}))
    const input={...request,feeds,simulation:true,expected,permissions}
    feeds.pop()
    const {report,reconcile}=assessCheckout(input,now)
    assert.equal(report.selection.total,5380)
    assert.equal(report.eligible,2)
    assert.equal(reconcile(request.receipt).status,'withheld')
    feeds.pop()
    assert.equal(assessCheckout(input,now).report.selection,null)
  `,
    ],
    { cwd: dir },
  )
})
