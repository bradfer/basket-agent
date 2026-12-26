import test from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
const read=p=>readFileSync(new URL('../'+p,import.meta.url),'utf8')
const manifest=JSON.parse(read('skills/family-shopping/modules.json'))
const policy=JSON.parse(read('examples/household-policy.example.json'))
test('module manifest M1-M11, weekly loop, may_pay false',()=>{
 assert.equal(manifest.schema,'basket.modules.v1'); assert.equal(manifest.may_pay,false)
 assert.deepEqual(manifest.modules.map(m=>m.id),['M1','M2','M3','M4','M5','M6','M7','M8','M9','M10','M11'])
 assert.deepEqual(manifest.defaultBundle.modules,['M1','M2','M3','M4','M5','M7','M9'])
 const ids=new Set(manifest.modules.map(m=>m.id))
 for(const m of manifest.modules){assert.ok(m.name&&m.job&&m.guardrail);for(const d of m.dependsOn)assert.ok(ids.has(d))}
})
test('household policy example is owner-approved shape, no payment/sharing leak',()=>{
 assert.equal(policy.schema,'basket.household-policy.v1'); assert.equal(policy.may_pay,false)
 assert.equal(policy.approval.ownerOnly,true); assert.equal(policy.approval.anyChangeExpires,true)
 assert.ok(policy.sharing.neverShare.includes('payment')); assert.ok(policy.sharing.neverShare.includes('child-data'))
 assert.ok(policy.intentTargets.every(i=>/user-stated/.test(i.note)))
})
test('packaging docs reposition have-need-use and label prompt pack weaker',()=>{
 assert.match(read('README.md'),/HAVE → NEED → BUY → USE → LEARN/)
 assert.match(read('docs/modules.md'),/Weekly loop/)
 assert.match(read('docs/prompt-pack.md'),/Weaker by design/)
 assert.match(read('skills/family-shopping/SKILL.md'),/Module router/)
 assert.match(read('docs/example-week.md'),/Synthetic only/)
})
