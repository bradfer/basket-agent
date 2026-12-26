import {planShop,mergeRequests,compareCart} from './core.mjs'
import {demo} from './demo.mjs'
import {schemas} from './schema.mjs'
const entries=[
 ['demo_shop','Test fictional groceries. No retailer or owner data.',{},()=>({simulation:true,...planShop(demo())})],
 ['plan_my_shop','Compare complete grocery quotes and return an owner review. Use integer minor units. See references/contract.md.',{policy:schemas.policy,quotes:schemas.quotes},planShop],
 ['merge_requests','Group household requests and flag possible duplicates without adding quantities.',{requests:schemas.requests},mergeRequests],
 ['review_my_shop','Compare a normalized cart with a fresh plan. This cannot authorize a purchase.',{policy:schemas.policy,quotes:schemas.quotes,cart:schemas.cart},compareCart]]
const paymentFields=new Set(['pay','payment','paymentmethod','paymentdetails','paymenttoken','paymenturl','card','cards','cardnumber','carddetails','cvv','cvc','pan','iban','bankaccount','wallet','maypay','checkouturl'])
function rejectPaymentFields(x,depth=0){
 if(depth>32)throw Error('invalid_input')
 if(Array.isArray(x)){for(const v of x)rejectPaymentFields(v,depth+1);return}
 if(x&&typeof x==='object')for(const [k,v] of Object.entries(x)){
  if(paymentFields.has(k.toLowerCase().replace(/[^a-z]/g,'')))throw Error('payment_field_rejected')
  rejectPaymentFields(v,depth+1)
 }
}
function valid(x,s){
 if(s.enum&&!s.enum.includes(x))return false
 switch(s.type){
  case 'object':{
   if(!x||typeof x!=='object'||Array.isArray(x))return false
   if(s.required?.some(k=>!Object.hasOwn(x,k)))return false
   return Object.entries(x).every(([k,v])=>{
    if(s.properties&&Object.hasOwn(s.properties,k))return valid(v,s.properties[k])
    if(s.additionalProperties===false)return false
    if(s.additionalProperties&&typeof s.additionalProperties==='object')return valid(v,s.additionalProperties)
    return true
   })
  }
  case 'array':return Array.isArray(x)&&x.length<=1000&&x.every(v=>valid(v,s.items))
  case 'string':return typeof x==='string'&&(s.minLength===undefined||x.length>=s.minLength)&&(s.maxLength===undefined||x.length<=s.maxLength)&&(!s.pattern||new RegExp(s.pattern).test(x))
  case 'integer':return Number.isSafeInteger(x)&&(s.minimum===undefined||x>=s.minimum)&&(s.maximum===undefined||x<=s.maximum)
  case 'boolean':return typeof x==='boolean'
  default:return true
 }
}
export const tools=entries.map(([name,description,properties])=>({name,description,inputSchema:{type:'object',properties,required:Object.keys(properties),additionalProperties:false},annotations:{readOnlyHint:true,openWorldHint:false,destructiveHint:false,idempotentHint:true}}))
export function run(name,args={}){
 const item=entries.find(x=>x[0]===name)
 if(!item)throw Error('unknown_tool')
 if(!args||typeof args!=='object'||Array.isArray(args)||Object.keys(args).some(x=>!Object.hasOwn(item[2],x)))throw Error('invalid_input')
 rejectPaymentFields(args)
 if(Object.entries(item[2]).some(([k,schema])=>!Object.hasOwn(args,k)||!valid(args[k],schema)))throw Error('invalid_input')
 return item[3](args)
}
