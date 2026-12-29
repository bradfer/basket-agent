// DIST-R3 combination registry. A grocer capability is only ever proven
// for one combination: retailer x country x agent channel x fulfilment
// mode x account state. A capability confirmed in one combination does
// not establish it in another, so entries never inherit across tuples.
// Desk evidence only: no feed integration, live prices or payment.
export const COMBINATION_SCHEMA = 'basket.grocer-combination.v1'
const CHANNELS = new Set(['browser', 'connected-app', 'mcp', 'dots', 'host-wallet', 'unknown'])
const FULFILMENT = new Set(['delivery', 'collection', 'both', 'unknown'])
const ACCOUNT = new Set(['guest', 'account', 'loyalty-account', 'unknown'])
const STATUS = new Set(['verified-desk', 'unverified', 'candidate'])
const RIGHTS = new Set(['allowed', 'restricted', 'forbidden', 'unknown'])
export const RIGHTS_QUESTIONS = [
  'compare',
  'cache',
  'displaySideBySide',
  'retain',
  'redistribute',
  'agentOutput',
  'marketingComparison',
]
const ALLOWED = new Set([
  'id',
  'retailer',
  'country',
  'channel',
  'fulfilment',
  'accountState',
  'status',
  'capabilities',
  'rights',
  'rightsBasis',
  'evidence',
  'verifiedOn',
  'recheckBy',
  'notes',
])
const date = (x) =>
  typeof x === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(x) && !Number.isNaN(Date.parse(x))

export function combinationKey(e) {
  return [e.retailer, e.country, e.channel, e.fulfilment, e.accountState].join('|')
}

export function validateCombination(e) {
  if (!e || typeof e !== 'object' || Array.isArray(e)) throw Error('entry must be an object')
  for (const k of Object.keys(e)) if (!ALLOWED.has(k)) throw Error(`unexpected field ${k}`)
  if (!e.id || !e.retailer) throw Error('id and retailer required')
  if (!/^[A-Z]{2}$/.test(e.country ?? '')) throw Error(`country must be ISO alpha-2: ${e.country}`)
  if (!CHANNELS.has(e.channel)) throw Error(`unknown channel ${e.channel}`)
  if (!FULFILMENT.has(e.fulfilment)) throw Error(`unknown fulfilment ${e.fulfilment}`)
  if (!ACCOUNT.has(e.accountState)) throw Error(`unknown accountState ${e.accountState}`)
  if (!STATUS.has(e.status)) throw Error(`unknown status ${e.status}`)
  if (!Array.isArray(e.capabilities)) throw Error('capabilities must be an array')
  // Unverified combinations claim nothing. That is the whole point.
  if (e.status === 'unverified' && e.capabilities.length)
    throw Error(`unverified combination ${e.id} cannot claim capabilities`)
  if (!e.rights || typeof e.rights !== 'object') throw Error('rights checklist required')
  for (const q of RIGHTS_QUESTIONS)
    if (!RIGHTS.has(e.rights[q]))
      throw Error(`rights.${q} must be allowed|restricted|forbidden|unknown`)
  if (!e.rightsBasis) throw Error('rightsBasis required (agreement or unknown)')
  if (!Array.isArray(e.evidence) || !e.evidence.length) throw Error('evidence links required')
  if (!date(e.verifiedOn) || !date(e.recheckBy))
    throw Error('verifiedOn/recheckBy must be YYYY-MM-DD')
  if (e.recheckBy <= e.verifiedOn) throw Error('recheckBy must be after verifiedOn')
  return e
}

export function validateRegistry(doc) {
  if (doc?.schema !== COMBINATION_SCHEMA) throw Error(`schema must be ${COMBINATION_SCHEMA}`)
  if (!Array.isArray(doc.entries) || !doc.entries.length) throw Error('entries required')
  const ids = new Set(),
    tuples = new Set()
  for (const e of doc.entries) {
    validateCombination(e)
    if (ids.has(e.id)) throw Error(`duplicate id ${e.id}`)
    ids.add(e.id)
    const key = combinationKey(e)
    if (tuples.has(key)) throw Error(`duplicate combination ${key}`)
    tuples.add(key)
  }
  return doc
}

// May this combination's prices be compared side by side? Only when the
// rights checklist explicitly allows it. Unknown means no.
export function comparisonPermitted(e) {
  validateCombination(e)
  return e.rights.compare === 'allowed' && e.rights.displaySideBySide === 'allowed'
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const { readFileSync } = await import('node:fs')
  const doc = validateRegistry(
    JSON.parse(readFileSync(process.argv[2] ?? 'evals/grocer-combinations.json', 'utf8')),
  )
  console.log(
    JSON.stringify(
      {
        schema: doc.schema,
        entries: doc.entries.length,
        verifiedDesk: doc.entries.filter((e) => e.status === 'verified-desk').length,
        unverified: doc.entries.filter((e) => e.status === 'unverified').length,
        comparisonPermitted: doc.entries.filter(comparisonPermitted).map((e) => e.id),
      },
      null,
      2,
    ),
  )
}
