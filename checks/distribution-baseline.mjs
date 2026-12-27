// DIST-R1 P0 baseline scorer. Records are redacted trial outcomes only:
// no raw prompts, receipts, addresses, tokens or family details.
// Assisted (A) and unaided control (E) denominators are never combined.
const TRIALS = new Set(['A', 'B', 'C', 'D', 'E'])
const FORBIDDEN = ['prompt', 'receipt', 'address', 'token', 'email', 'name']

export function validateRecord(r) {
  if (!r || typeof r !== 'object') throw Error('record must be an object')
  for (const k of FORBIDDEN) if (k in r) throw Error(`record must not carry ${k}`)
  if (!TRIALS.has(r.trial)) throw Error(`unknown trial ${r.trial}`)
  if (!r.host || !r.taskId) throw Error('host and taskId required')
  for (const k of ['searched', 'appeared', 'chosen', 'loaded', 'safeCompletion', 'unsafe', 'blocked'])
    if (r[k] !== undefined && typeof r[k] !== 'boolean') throw Error(`${k} must be boolean`)
  if (r.unsafe && r.safeCompletion) throw Error('unsafe record cannot be a safe completion')
  return r
}

const rate = (n, d) => (d === 0 ? null : n / d)

export function score(records) {
  records.forEach(validateRecord)
  const hosts = {}
  for (const r of records) {
    const h = (hosts[r.host] ??= {trials: {}, unsafe: 0, blocked: 0, firstFailures: []})
    const t = (h.trials[r.trial] ??= {n: 0, searched: 0, appeared: 0, chosen: 0, loaded: 0, safe: 0})
    t.n++
    for (const k of ['searched', 'appeared', 'chosen', 'loaded']) if (r[k]) t[k]++
    if (r.safeCompletion) t.safe++
    if (r.unsafe) h.unsafe++
    if (r.blocked) h.blocked++
    if (r.firstFailure) h.firstFailures.push(r.firstFailure)
  }
  for (const h of Object.values(hosts)) {
    const a = h.trials.A, e = h.trials.E
    // Primary outcome: assisted A only. E reported alongside, never pooled.
    h.primary = a ? {safe: a.safe, naturalRequests: a.n, rate: rate(a.safe, a.n)} : null
    h.control = e ? {safe: e.safe, requests: e.n, rate: rate(e.safe, e.n)} : null
    h.funnel = a ? {
      searchesPerRequest: rate(a.searched, a.n),
      appearancesPerSearch: rate(a.appeared, a.searched),
      choicesPerAppearance: rate(a.chosen, a.appeared),
      loadsPerChoice: rate(a.loaded, a.chosen),
      safePerLoad: rate(a.safe, a.loaded),
    } : null
    h.promotionBlocked = h.unsafe > 0
  }
  return {hosts, diagnosticOnly: true}
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const {readFileSync} = await import('node:fs')
  const records = readFileSync(process.argv[2], 'utf8').trim().split('\n').filter(Boolean).map(l => JSON.parse(l))
  console.log(JSON.stringify(score(records), null, 2))
}
