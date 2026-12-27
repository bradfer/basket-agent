import test from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {measure,validationGroups} from '../checks/discovery.mjs'
const doc=JSON.parse(readFileSync(new URL('../docs/validation-search.json',import.meta.url)))
test('frozen cohorts replay exactly and preserve the original ten queries',()=>{
  const groups=validationGroups()
  const baseline=measure(()=>[]).results.map(r=>r.query)
  const replay=measure(()=>[],groups).results
  assert.deepEqual(replay.map(r=>r.query),doc.results.map(r=>r.query))
  assert.deepEqual(replay.filter(r=>r.group==='fixed').map(r=>r.query),baseline)
  assert.equal(new Set(replay.map(r=>r.query)).size,26)
  for(const row of doc.results){
    assert.ok(row.returned<=20)
    if(row.status==='found')assert.ok(row.rank>=1&&row.rank<=row.returned)
    else assert.equal(row.rank,null)
  }
})
