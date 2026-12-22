import assert from 'node:assert/strict'
import {readReceipt} from '@bradfer/basket-agent/ireland'
import {sample} from './node_modules/@bradfer/basket-agent/examples/receipt.mjs'
const {receipt,batch}=sample()
assert.equal(readReceipt(receipt).paid,5709)
assert.throws(()=>readReceipt(receipt.replace('5709','5708')),/unreconciled_payment/)
console.log('PASS: installed receipt import, mismatched total rejected')
import {spawnSync} from 'node:child_process'
import {fileURLToPath} from 'node:url'
const cli=fileURLToPath(new URL('./node_modules/.bin/basket-compare',import.meta.url))
const run=(arg,input)=>spawnSync(cli,[arg],{input,encoding:'utf8'})
const example=run('--sample-input')
assert.equal(example.status,0)
const good=run('--stdin',example.stdout)
assert.equal(good.status,0)
assert.equal(JSON.parse(good.stdout).switchingEstimate,329)
const input=JSON.parse(example.stdout)
input.batch.feeds.forEach(f=>f.evidence='guide')
const guide=run('--stdin',JSON.stringify(input))
assert.equal(guide.status,3)
assert.equal(JSON.parse(guide.stdout).historicalDifference,null)
const bad=run('--stdin','{"private":"never-print-this"')
assert.equal(bad.status,2)
assert.doesNotMatch(bad.stderr+bad.stdout,/never-print-this/)
console.log('PASS: packaged receipt CLI, comparison, guide-price refusal, private error handling')
