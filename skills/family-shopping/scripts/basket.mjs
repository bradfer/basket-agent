#!/usr/bin/env node
import {createInterface} from 'node:readline'
import {demo} from './demo.mjs'
import {tools,run} from './tools.mjs'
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
   case 'initialize':return ok({protocolVersion:versions.includes(req.params?.protocolVersion)?req.params.protocolVersion:versions[0],serverInfo:{name:'basket-agent',version:'0.4.0'},capabilities:{tools:{}}})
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
  if(command==='manifest')print((await import('./catalogue.mjs')).catalogue())
  else if(command==='fixture')print(demo())
  else if(command==='tools')print(tools)
  else {
   let body=''
   if(!process.stdin.isTTY||command!=='demo_shop'){
    for await(const chunk of process.stdin.setEncoding('utf8'))body+=chunk
   }
   let args
   try{args=command==='demo_shop'&&!body.trim()?{}:JSON.parse(body)}
   catch{throw Error('invalid_input')}
   print(run(command,args))
  }
 }catch(e){print({error:e.message,may_pay:false});process.exitCode=1}
}
