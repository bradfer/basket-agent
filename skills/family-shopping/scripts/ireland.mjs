// Host boundary. Never expose catalogue editing or quote attestations as agent tools.
import {planShop} from './core.mjs'
const labels=new Map([['tesco-ie','Tesco Ireland'],['dunnes-ie','Dunnes Stores'],['supervalu-ie','SuperValu']])
const validId=x=>typeof x==='string' && /^[a-zA-Z0-9_-]{1,80}$/.test(x)
function requireValue(ok,reason){if(!ok)throw Error(reason)}
const key=(store,sku)=>JSON.stringify([store,sku])

// Only normalize a single measured pack. Never collapse a multipack or infer an item by title.
function measure(pack){
  requireValue(typeof pack==='string' && pack.length<=32,'invalid_pack')
  const m=/^([1-9]\d{0,5}|0)(?:\.(\d{1,3}))? *(ml|l|kg|g|each)$/i.exec(pack.trim())
  if(!m) return null
  const u=m[3].toLowerCase()
  const thousandths=Number(m[1])*1000+Number((m[2]||'').padEnd(3,'0'))
  const n=['l','kg'].includes(u)?thousandths:thousandths/1000
  requireValue(Number.isSafeInteger(n)&&n>0,'invalid_pack')
  return {n,base:['l','ml'].includes(u)?'L':u==='each'?'each':'kg'}
}

function indexCatalogue(catalogue){
  requireValue(Array.isArray(catalogue)&&catalogue.length<=50000,'invalid_catalogue')
  const index=new Map()
  for(const row of catalogue){
    requireValue(labels.has(row?.store)&&validId(row.native)&&validId(row.id)&&validId(row.sku)&&
      row.verified===true&&Array.isArray(row.claims)&&row.claims.every(validId),'unverified_mapping')
    const k=key(row.store,row.native)
    requireValue(!index.has(k),'ambiguous_mapping')
    index.set(k,row)
  }
  return index
}

function convert(feed,policy,index,simulation){
  const {store,quoteId,household,revision,currency,destination,method,slot,at,expires,
    fees,discount,discountVerified,minimum,basis,checkout}=feed
  requireValue(feed.verified===true,'unverified_source')
  requireValue(Array.isArray(feed.lines)&&feed.lines.length===policy.items.length,'incomplete')
  const units=[]
  const lines=feed.lines.map(line=>{
    requireValue(validId(line?.native),'invalid_product')
    const row=index.get(key(store,line.native))
    requireValue(row,'unknown_product')
    const item=policy.items.find(i=>i.id===row.id)
    requireValue(item,'unexpected_product')
    const expected=measure(item.pack)
    for(const pack of [row.pack,line.pack]){
      const actual=measure(pack)
      requireValue(expected ? actual?.base===expected.base && actual.n===expected.n : item.pack===pack,'pack_mismatch')
    }
    const {unit,qty,stock}=line
    requireValue(Number.isSafeInteger(unit)&&unit>0&&unit<=100000000,'invalid_price')
    if(expected) units.push({id:item.id,per:expected.base,
      cents:Math.round(unit*(expected.base==='each'?1:1000)/expected.n)})
    return {id:row.id,sku:row.sku,pack:item.pack,qty,stock,unit,claims:[...row.claims]}
  })
  const quote={store:(simulation?'Simulation · ':'')+labels.get(store),quoteId,household,revision,currency,
    destination,method,slot,at,expires,fees,discount,discountVerified,minimum,basis,checkout,lines}
  return {quote,units}
}

export function importIreland({policy,catalogue,feeds,simulation},now=Date.now()){
  requireValue(policy?.currency==='EUR'&&Number.isSafeInteger(policy.revision)&&policy.revision>=0&&Array.isArray(policy.items)&&policy.items.length>0&&policy.items.length<=200&&typeof simulation==='boolean'&&Number.isSafeInteger(now),'invalid_input')
  requireValue(Array.isArray(feeds)&&feeds.length>0&&feeds.length<=labels.size,'invalid_feeds')
  requireValue(feeds.every(f=>labels.has(f?.store)&&validId(f.quoteId)&&f.simulation===simulation),'invalid_source')
  for(const field of ['store','quoteId'])requireValue(new Set(feeds.map(f=>f[field])).size===feeds.length,'duplicate_source')
  const index=indexCatalogue(catalogue)
  const quotes=[],audit=[],prices=[]
  for(const feed of feeds){
    const event={store:feed.store,revision:policy.revision,checkedAt:now,simulation}
    let converted
    try{converted=convert(feed,policy,index,simulation)}
    catch(error){
      if(!['unverified_source','incomplete','invalid_product','unknown_product','unexpected_product',
        'invalid_pack','pack_mismatch','invalid_price'].includes(error.message))throw error
      audit.push({...event,decision:'excluded',reason:error.message})
      continue
    }
    const {quote,units}=converted
    const verdict=planShop({policy,quotes:[quote]},now).quotes[0]
    if(!verdict.eligible){
      audit.push({...event,decision:'excluded',reason:verdict.reason.split(':')[0]})
      continue
    }
    audit.push({...event,decision:'eligible'})
    quotes.push(quote)
    prices.push({store:feed.store,units})
  }
  const plan=quotes.length?planShop({policy,quotes},now):{status:'blocked',next:'resolve_exclusions',may_pay:false}
  return {simulation,may_pay:false,quotes,prices,audit,plan}
}

// A deliberately narrow local exchange format. Never pass raw emails to this parser.
export function readReceipt(tsv,now=Date.now()){
  requireValue(typeof tsv==='string'&&tsv.length<=65536&&Number.isSafeInteger(now),'invalid_receipt')
  const rows=tsv.replaceAll('\r\n','\n').replace(/\n$/,'').split('\n').map(row=>row.split('\t'))
  const header=rows.shift()
  const [kind,mode,store,date,currency,method,zone,household]=header
  requireValue(header.length===8&&kind==='final-v1'&&['sample','actual'].includes(mode)&&
    labels.has(store)&&currency==='EUR'&&['delivery','collection'].includes(method)&&
    validId(zone)&&validId(household),'invalid_header')
  const at=Date.parse(date)
  requireValue(Number.isFinite(at)&&date===new Date(at).toISOString()&&at>0&&at<=now,'invalid_date')
  function number(value,limit=100000000){
    requireValue(typeof value==='string'&&/^(0|[1-9][0-9]{0,8})$/.test(value)&&Number(value)<=limit,'invalid_number')
    return Number(value)
  }
  const end=rows.pop()
  requireValue(end?.length===4&&end[0]==='paid'&&rows.length>=1&&rows.length<=200,'invalid_summary')
  const [fees,discount,paid]=end.slice(1).map(x=>number(x))
  const seen=new Set()
  let goods=0
  const lines=rows.map(row=>{
    const [tag,native,pack,count,amount]=row
    requireValue(row.length===5&&tag==='item'&&validId(native)&&!seen.has(native)&&
      /^[A-Za-z0-9][A-Za-z0-9. x-]{0,31}$/.test(pack),'invalid_line')
    seen.add(native)
    const qty=number(count,999),lineTotal=number(amount)
    requireValue(qty>0&&lineTotal>0,'invalid_line')
    goods+=lineTotal
    return {native,pack,qty,lineTotal}
  })
  requireValue(discount<=goods&&goods+fees-discount===paid,'unreconciled_payment')
  return {simulation:mode==='sample',store,at,method,zone,household,lines,goods,fees,discount,paid,currency}
}
