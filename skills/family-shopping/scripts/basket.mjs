#!/usr/bin/env node
import {createInterface} from 'node:readline'
import {planShop,mergeRequests,compareCart} from './core.mjs'
import {demo} from './demo.mjs'
import {schemas} from './schema.mjs'
const entries=[
 ['demo_shop','Test fictional groceries. No retailer or owner data.',{},()=>({simulation:true,...planShop(demo())})],
 ['plan_my_shop','Compare complete grocery quotes and return an owner review. Use integer minor units. See references/contract.md.',{policy:schemas.policy,quotes:schemas.quotes},planShop],
 ['merge_requests','Group household requests and flag possible duplicates without adding quantities.',{requests:schemas.requests},mergeRequests],
 ['review_my_shop','Compare a normalized cart with a fresh plan. This cannot authorize a purchase.',{policy:schemas.policy,quotes:schemas.quotes,cart:schemas.cart},compareCart]]
const tools=entries.map(([name,description,properties])=>({name,description,inputSchema:{type:'object',properties,required:Object.keys(properties),additionalProperties:false},annotations:{readOnlyHint:true,openWorldHint:false,destructiveHint:false,idempotentHint:true}}))
function run(name,args={}){
 const item=entries.find(x=>x[0]===name)
 if(!item)throw Error('unknown_tool')
 if(!args||typeof args!=='object'||Array.isArray(args)||Object.keys(args).some(x=>!Object.hasOwn(item[2],x)))throw Error('invalid_input')
 return item[3](args)
}
const print=x=>console.log(JSON.stringify(x))
const versions=['2025-11-25','2025-06-18','2025-03-26']
function rpc(line){
 let id=null
 const fail=(code,message)=>print({jsonrpc:'2.0',id,error:{code,message}})
 try{
  const req=JSON.parse(line)
  if(req?.jsonrpc!=='2.0'||typeof req.method!=='string')return fail(-32600,'Invalid request')
  if(!Object.hasOwn(req,'id'))return
  id=req.id
  const ok=result=>print({jsonrpc:'2.0',id,result})
  switch(req.method){
   case 'initialize':return ok({protocolVersion:versions.includes(req.params?.protocolVersion)?req.params.protocolVersion:versions[0],serverInfo:{name:'basket-agent',version:'0.1.0'},capabilities:{tools:{}}})
   case 'ping':return ok({})
   case 'tools/list':return ok({tools})
   case 'tools/call':{
    try{
     const data=run(req.params?.name,req.params?.arguments)
     return ok({structuredContent:data,content:[{type:'text',text:JSON.stringify(data)}]})
    }catch(e){return ok({isError:true,content:[{type:'text',text:e.message}]})}
   }
   default:return fail(-32601,'Unknown method')
  }
 }catch{return fail(-32700,'Parse error')}
}
const command=process.argv[2]
if(command==='mcp'){
 for await(const line of createInterface({input:process.stdin}))rpc(line)
}else{
 try{
  if(command==='fixture')print(demo())
  else if(command==='demo_shop')print(run(command))
  else if(command==='tools')print(tools)
  else {let body='';for await(const chunk of process.stdin.setEncoding('utf8'))body+=chunk;print(run(command,JSON.parse(body)))}
 }catch(e){print({error:e.message,may_pay:false});process.exitCode=1}
}
