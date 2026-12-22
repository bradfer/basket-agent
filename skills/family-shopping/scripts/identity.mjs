import {createPublicKey,verify} from 'node:crypto'
import {auditedHousehold} from './core.mjs'
const deny=()=>{throw Error('identity_denied')}
const str=x=>typeof x==='string'&&x.length>0&&x.length<=512
export function identityHousehold(policy,{issuer,audience,keys,roles,grant,journal}){
 if(!str(issuer)||!issuer.startsWith('https://')||!str(audience)||typeof grant!=='function')deny()
 const pinned=new Map(Object.entries(keys).map(([id,key])=>{const k=createPublicKey(key);if(k.asymmetricKeyType!=='rsa'||k.asymmetricKeyDetails.modulusLength<2048)deny();return [id,k]}))
 const members=structuredClone(roles)
 const room=auditedHousehold(policy,members,journal)
 const household=policy.household
 function auth(token,scope,now){
  if(typeof token!=='string'||token.length>16384||!Number.isSafeInteger(now))deny()
  const a=token.split('.');if(a.length!==3||a.some(x=>!/^[A-Za-z0-9_-]+$/.test(x)))deny()
  let h,p
  try{h=JSON.parse(Buffer.from(a[0],'base64url'));p=JSON.parse(Buffer.from(a[1],'base64url'))}catch{deny()}
  if(!h||!p||h.alg!=='RS256'||h.crit!==undefined||!pinned.has(h.kid)||!verify('RSA-SHA256',Buffer.from(a.slice(0,2).join('.')),pinned.get(h.kid),Buffer.from(a[2],'base64url')))deny()
  const t=Math.floor(now/1000)
  if(p.iss!==issuer||!(p.aud===audience||Array.isArray(p.aud)&&p.aud.includes(audience))||!str(p.sub)||!Number.isSafeInteger(p.exp)||p.exp<=t||!Number.isSafeInteger(p.iat)||p.iat>t||p.exp-p.iat>3600||p.nbf!==undefined&&(!Number.isSafeInteger(p.nbf)||p.nbf>t)||typeof p.scope!=='string'||!p.scope.split(' ').includes(scope)||!Object.hasOwn(members,p.sub))deny()
  const g=grant(p.sub)
  if(!g||g.household!==household||g.revoked!==false||g.role!==members[p.sub]||!['owner','contributor'].includes(g.role)||!Number.isSafeInteger(g.expires)||g.expires<=now||!Array.isArray(g.scopes)||!g.scopes.includes(scope))deny()
  return p.sub
 }
 return {
  read(token,now=Date.now()){auth(token,'basket:read',now);return room.read()},
  dispatch(token,action,now=Date.now()){
   const scopes=new Map([['request','basket:request'],['resolve','basket:resolve'],['approve','basket:approve'],['revoke','basket:revoke']])
   if(!scopes.has(action?.type))deny()
   return room.dispatch(auth(token,scopes.get(action.type),now),action,now)
  }
 }
}
