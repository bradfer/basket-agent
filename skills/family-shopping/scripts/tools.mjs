import {planShop,mergeRequests,compareCart} from './core.mjs'
import {demo} from './demo.mjs'
import {schemas} from './schema.mjs'
const entries=[
 ['demo_shop','Test fictional groceries. No retailer or owner data.',{},()=>({simulation:true,...planShop(demo())})],
 ['plan_my_shop','Compare complete grocery quotes and return an owner review. Use integer minor units. See references/contract.md.',{policy:schemas.policy,quotes:schemas.quotes},planShop],
 ['merge_requests','Group household requests and flag possible duplicates without adding quantities.',{requests:schemas.requests},mergeRequests],
 ['review_my_shop','Compare a normalized cart with a fresh plan. This cannot authorize a purchase.',{policy:schemas.policy,quotes:schemas.quotes,cart:schemas.cart},compareCart]]
export const tools=entries.map(([name,description,properties])=>({name,description,inputSchema:{type:'object',properties,required:Object.keys(properties),additionalProperties:false},annotations:{readOnlyHint:true,openWorldHint:false,destructiveHint:false,idempotentHint:true}}))
export function run(name,args={}){
 const item=entries.find(x=>x[0]===name)
 if(!item)throw Error('unknown_tool')
 if(!args||typeof args!=='object'||Array.isArray(args)||Object.keys(args).some(x=>!Object.hasOwn(item[2],x)))throw Error('invalid_input')
 return item[3](args)
}
