// Trusted host only. No storage. The host authenticates actors and supplies one complete history.
function need(ok) {
  if (!ok) throw Error('invalid_learning_evidence')
}
const id = (x) => typeof x === 'string' && /^[a-zA-Z0-9_-]{1,80}$/.test(x)
const count = (x) => Number.isInteger(x) && x >= 0 && x <= 999

export function policyStaples(policy) {
  need(
    policy?.schema === 'basket.household-policy.v1' &&
      policy.may_pay === false &&
      Number.isSafeInteger(policy.version) &&
      policy.version > 0 &&
      id(policy.roles?.owner) &&
      Array.isArray(policy.staples) &&
      policy.staples.length <= 100 &&
      Array.isArray(policy.neverBuy) &&
      policy.neverBuy.every(id),
  )
  const seen = new Set()
  const staples = policy.staples.map(({ item, pack, minimum }) => {
    need(
      id(item) &&
        !seen.has(item) &&
        typeof pack === 'string' &&
        pack.trim() &&
        pack.length <= 80 &&
        count(minimum),
    )
    seen.add(item)
    return { id: item, pack, minimum }
  })
  return {
    version: policy.version,
    staples: staples.filter((s) => !policy.neverBuy.includes(s.id)),
    may_pay: false,
  }
}

export function proposeLearning({ policy, household, consent, weeks }) {
  if (consent !== true) return { status: 'disabled', suggestions: [], may_pay: false }
  const { staples, version } = policyStaples(policy)
  need(id(household) && Array.isArray(weeks) && weeks.length === 4)
  const observations = new Map(staples.map((s) => [s.id, []]))
  let previous = null
  for (const w of weeks) {
    need(
      w?.household === household &&
        w.version === version &&
        Number.isSafeInteger(w.week) &&
        w.week > 0 &&
        (previous === null || w.week === previous + 1) &&
        Array.isArray(w.lines) &&
        w.lines.length <= 100,
    )
    previous = w.week
    const seen = new Set()
    for (const l of w.lines) {
      need(id(l?.id) && !seen.has(l.id))
      seen.add(l.id)
      const s = staples.find((x) => x.id === l.id)
      if (!s || l.confirmed !== true || l.pack !== s.pack) continue
      need(count(l.short) && count(l.wasted))
      observations.get(l.id).push(l)
    }
  }
  const suggestions = []
  for (const s of staples) {
    const rows = observations.get(s.id)
    if (rows.length !== 4) continue
    const short = rows.filter((l) => l.short > 0).length,
      wasted = rows.filter((l) => l.wasted > 0).length
    const step = short >= 3 && !wasted ? 1 : wasted >= 3 && !short ? -1 : 0
    const minimum = s.minimum + step
    if (step && count(minimum))
      suggestions.push({
        id: s.id,
        pack: s.pack,
        from: s.minimum,
        minimum,
        shortWeeks: short,
        wasteWeeks: wasted,
      })
  }
  return {
    status: suggestions.length ? 'ask_owner' : 'no_change',
    version,
    through: previous,
    suggestions,
    may_pay: false,
  }
}

// Recompute against the current host snapshot. Return a draft, never persist it.
export function reviewLearning(input, { actor, household, version, through, choice, accepted }) {
  const result = proposeLearning(input)
  need(
    result.status === 'ask_owner' &&
      actor === input.policy.roles.owner &&
      household === input.household &&
      version === result.version &&
      through === result.through,
  )
  const pick = result.suggestions.find((s) => s.id === choice?.id)
  need(
    pick &&
      pick.pack === choice.pack &&
      pick.minimum === choice.minimum &&
      pick.from === choice.from,
  )
  if (accepted !== true) return { status: 'unchanged', may_pay: false }
  return {
    status: 'draft',
    baseVersion: version,
    update: { item: pick.id, pack: pick.pack, minimum: pick.minimum },
    next: 'host_version_check_and_requote',
    may_pay: false,
  }
}
