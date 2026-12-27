// Synthetic host behaviour, no private household data. Run from two installed clients.
import {createRequire} from 'node:module'
import {resolve} from 'node:path'
import {pathToFileURL} from 'node:url'
import {readFileSync} from 'node:fs'
import assert from 'node:assert/strict'
const req=createRequire(resolve('client.mjs'))
const {policyStaples,proposeLearning,reviewLearning}=await import(pathToFileURL(req.resolve('@bradfer/basket-agent/household')))
if(process.argv[2]==='source'){
  const policy=JSON.parse(readFileSync('node_modules/@bradfer/basket-agent/examples/household-policy.example.json'))
  const weeks=[1,2,3,4].map(week=>({week,version:policy.version,household:'example',
    lines:policy.staples.map(s=>({id:s.item,pack:s.pack,confirmed:true,
      short:Number(s.item==='milk'&&week>1),wasted:Number(s.item==='bread')}))}))
  const {staples,version}=policyStaples(policy)
  const result=proposeLearning({household:'example',policy,weeks,consent:true})
  // Test oracle crosses the harness separately from the portable data.
  process.stdout.write(JSON.stringify({data:{staples,version,weeks},expected:result}))
}else{
  const {data,expected}=JSON.parse(readFileSync(0,'utf8'))
  assert.deepEqual(Object.keys(data).sort(),['staples','version','weeks'])
  // The receiving host supplies fresh identity, consent and restrictions.
  const policy={schema:'basket.household-policy.v1',version:data.version,may_pay:false,
    roles:{owner:'new-owner'},neverBuy:[],staples:data.staples.map(({id,pack,minimum})=>({item:id,pack,minimum}))}
  const input={household:'example',policy,weeks:data.weeks}
  assert.equal(proposeLearning(input).status,'disabled')
  input.consent=true
  const result=proposeLearning(input)
  assert.deepEqual(result,expected)
  assert.deepEqual(result.suggestions.map(s=>[s.id,s.minimum]),[['milk',2],['bread',0]])
  const decision={actor:'new-owner',household:input.household,choice:result.suggestions[0],
    through:4,version:policy.version,accepted:true}
  assert.throws(()=>reviewLearning(input,{...decision,actor:'parent-a'}))
  assert.throws(()=>reviewLearning({...input,household:'different'},decision))
  assert.throws(()=>reviewLearning({...input,consent:false},decision))
  assert.throws(()=>reviewLearning(input,{...decision,version:0}))
  assert.equal(reviewLearning(input,decision).status,'draft')
  assert.equal(policy.staples[0].minimum,1)
  policy.neverBuy=['milk']
  assert.throws(()=>reviewLearning(input,decision))
  console.log('PASS: four weeks replayed, old authority refused, local exclusions preserved')
}
