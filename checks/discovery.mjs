import {readFileSync} from 'node:fs'
import {execFileSync} from 'node:child_process'
import {pathToFileURL} from 'node:url'

const sets=JSON.parse(readFileSync(new URL('searches.json',import.meta.url)))
export const target='bradfer/basket-agent'
export function classify(rows){
  if(!Array.isArray(rows)||rows.some(r=>typeof r?.full_name!=='string')) throw Error('unavailable')
  const rank=rows.slice(0,20).findIndex(x=>x.full_name.toLowerCase()===target)+1
  return {status:rank?'found':'miss',rank:rank||null}
}
export function measure(search,groups=sets){
  const results=[]
  for(const [group,queries] of Object.entries(groups)){
    for(const q of queries){
      const query=q+' in:readme is:public'
      let result
      try { result=classify(search(query)) }
      catch { result={status:'unavailable',rank:null} }
      results.push({group,query,...result})
    }
  }
  return {at:new Date().toISOString(),target,limit:20,results}
}
if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href){
  const groups=process.argv.includes('--validation')?validationGroups():sets
  const report=measure(query=>{
    const r=JSON.parse(execFileSync('gh',['api','-X','GET','search/repositories','-f','q='+query,'-f','per_page=20'],{stdio:['ignore','pipe','pipe']}))
    if(r.incomplete_results!==false) throw Error('incomplete')
    return r.items
  },groups)
  console.log(JSON.stringify(report,null,2))
  if(report.results.some(r=>r.status==='unavailable')) process.exitCode=1
}

export function validationGroups(){
  const groups={}
  const snapshot=JSON.parse(readFileSync(new URL('../docs/validation-search.json',import.meta.url),'utf8'))
  for(const {group,query} of snapshot.results){
    (groups[group]??=[]).push(query.replace(/ in:readme is:public$/,''))
  }
  return groups
}
