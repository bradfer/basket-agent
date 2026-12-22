import test from 'node:test'
import assert from 'node:assert/strict'
import {sample} from '../examples/receipt.mjs'
import {readReceipt} from '@bradfer/basket-agent/ireland'
const now=1700000000000
const {receipt}=sample(now)
test('reconcile a final receipt including charges with Windows line endings',()=>{
 const r=readReceipt(receipt.replaceAll('\n','\r\n'),now)
 assert.equal(r.lines.length,16)
 assert.equal(r.paid,5709)
 assert.equal(r.goods+r.fees-r.discount,r.paid)
 assert.equal(r.simulation,true)
})
for(const [name,change] of Object.entries({
 guide:r=>r.replace('final-v1','guide'),
 extra:r=>r+'secret@example.org\n',
 future:r=>r.replace(new Date(now-7*86400000).toISOString(),new Date(now+1).toISOString()),
 currency:r=>r.replace('EUR','USD'),
 duplicate:r=>r.replace('sample-1-1\t','sample-1-0\t'),
 decimal:r=>r.replace('5709','57.09'),
 mismatch:r=>r.replace('5709','5708'),
 missing:r=>r.split('\n').slice(0,-2).join('\n'),
 formula:r=>r.replace('sample-1-0','=test'),
 size:r=>r.repeat(500),
 quantity:r=>r.replace('2000 ml\t2','2000 ml\t0')
})) test('reject receipt '+name,()=>assert.throws(()=>readReceipt(change(receipt),now),/^Error: (invalid_|unreconciled_)/))
