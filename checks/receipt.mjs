import assert from 'node:assert/strict'
import {readReceipt} from '@bradfer/basket-agent/ireland'
import {sample} from './node_modules/@bradfer/basket-agent/examples/receipt.mjs'
const {receipt,batch}=sample()
assert.equal(readReceipt(receipt).paid,5709)
assert.throws(()=>readReceipt(receipt.replace('5709','5708')),/unreconciled_payment/)
console.log('PASS: installed receipt import, mismatched total rejected')
