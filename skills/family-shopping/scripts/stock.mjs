// Pure replay over a trusted, ordered host journal. Never accept roles or confirmations from model output.
const text = (x) => typeof x === 'string' && x.trim().length > 0 && x.length <= 180
const count = (x, max) => Number.isSafeInteger(x) && x >= 0 && x <= max
function need(ok, reason = 'invalid_stock') {
  if (!ok) throw Error(reason)
}

export function reviewStock(
  { policy, replaceable = [], events = [], members, maxAgeMs },
  now = Date.now(),
) {
  need(
    text(policy?.household) &&
      count(policy.revision, 1e8) &&
      Array.isArray(policy.items) &&
      policy.items.length > 0 &&
      policy.items.length <= 200 &&
      Array.isArray(events) &&
      events.length <= 5000 &&
      Array.isArray(replaceable) &&
      members &&
      typeof members === 'object' &&
      Number.isSafeInteger(now) &&
      now > 0 &&
      Number.isSafeInteger(maxAgeMs) &&
      maxAgeMs > 0,
  )
  const stock = new Map()
  for (const item of policy.items) {
    need(
      text(item?.id) &&
        !stock.has(item.id) &&
        text(item.pack) &&
        count(item.qty, 999) &&
        item.qty > 0,
    )
    stock.set(item.id, { item, observations: [], skip: null })
  }
  need(
    events.every((e) => e?.household === policy.household && e?.revision === policy.revision),
    'stock_context',
  )
  need(replaceable.every((id) => stock.has(id)) && new Set(replaceable).size === replaceable.length)
  const enabled = new Set(replaceable),
    keys = new Set(),
    audit = []
  let last = 0,
    corrections = 0,
    seconds = 0,
    missed = null
  function assess(row, at) {
    const { item, observations } = row
    if (!enabled.has(item.id)) return 'explicit_purchase'
    if (!observations.length) return 'unknown'
    const live = observations.filter((e) => at - e.at < maxAgeMs)
    if (!live.length) return 'stale'
    if (live.some((e) => e.pack !== item.pack)) return 'different_pack'
    if (live.some((e) => e.type === 'prediction')) return 'unconfirmed'
    if (new Set(live.map((e) => e.qty)).size !== 1) return 'conflict'
    if (live[0].qty === 0) return 'empty'
    return live[0].qty >= item.qty ? 'covered' : 'partial'
  }
  for (const e of events) {
    need(text(e.key) && !keys.has(e.key), 'duplicate_event')
    need(Number.isSafeInteger(e.at) && e.at > 0 && e.at >= last && e.at <= now, 'stock_clock')
    need(text(e.actor) && Object.hasOwn(members, e.actor), 'stock_denied')
    const role = members[e.actor]
    const owner = role === 'owner'
    need(owner || role === 'member' || role === 'agent', 'stock_denied')
    keys.add(e.key)
    last = e.at
    if (e.type === 'effort') {
      need(role !== 'agent' && count(e.seconds, 86400))
      seconds += e.seconds
    } else if (e.type === 'outcome') {
      need(owner && count(e.missedEssentials, 200))
      missed = e.missedEssentials
    } else {
      const row = stock.get(e.id)
      need(row, 'unknown_item')
      if (['confirm', 'correct', 'prediction'].includes(e.type)) {
        need(text(e.pack) && count(e.qty, 999))
        need(e.type === 'prediction' || role !== 'agent', 'stock_denied')
        if (e.type === 'correct') {
          need(owner && row.observations.length > 0, 'correction_requires_owner_and_history')
          row.observations = []
          corrections++
        }
        row.observations.push(e)
        row.skip = null
      } else if (e.type === 'skip') {
        need(owner, 'stock_denied')
        need(
          !row.skip && assess(row, e.at) === 'covered' && e.basedOn === row.observations.at(-1).key,
          'skip_not_confirmed',
        )
        row.skip = e.key
      } else if (e.type === 'undo') {
        need(owner && row.skip && e.basedOn === row.skip, 'invalid_undo')
        row.skip = null
      } else throw Error('unknown_stock_event')
    }
    audit.push({ key: e.key, type: e.type, at: e.at, role })
  }
  const items = [],
    decisions = []
  for (const row of stock.values()) {
    const reason = assess(row, now)
    const action =
      reason === 'covered'
        ? row.skip
          ? 'skip'
          : 'suggest_skip'
        : ['unconfirmed', 'conflict', 'stale', 'different_pack'].includes(reason)
          ? 'ask'
          : 'keep'
    if (action !== 'skip') items.push(structuredClone(row.item))
    decisions.push({
      id: row.item.id,
      action,
      reason,
      basedOn: row.skip ?? row.observations.at(-1)?.key ?? null,
    })
  }
  return {
    revision: policy.revision,
    items,
    decisions,
    audit,
    may_pay: false,
    next: !items.length
      ? 'review_empty_list'
      : items.length < stock.size
        ? 'review_revised_list'
        : 'review_list',
    metrics: {
      corrections,
      missedEssentials: missed,
      maintenanceMinutes: events.some((e) => e.type === 'effort') ? seconds / 60 : null,
    },
  }
}
