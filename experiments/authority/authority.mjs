// Basket authority-by-stakes (experiment, synthetic only).
//
// Plain example: one parent approves everything, so the protocol quietly
// makes their load official and the log becomes a blame address ("you
// signed it"). This experiment moves judgement back into the open:
// authority scales with stakes, approver roles delegate and expire, any
// human may propose a rule change, claim conflicts freeze and converse
// instead of being arbitrated, effort is measured only with consent and
// never ranked, and the second human is equal — not a guest interface.
//
// Boundaries: simulation/spec only under the simulation freeze. No
// identity service, no payment, no live prices, no allergen claim.
// Graduate only when a pilot failure names the need. Review 2027-02-28.

const fail = (code) => {
  throw Error(code)
}
const clone = (x) => structuredClone(x)
const isInt = (x) => Number.isSafeInteger(x)

// Stakes tiers. Routine work inside agreed bounds needs no named
// approver; identity, dietary/protected rules, budget limits and who
// may propose always do. Protected is never delegable by band.
export const STAKES = Object.freeze(['routine', 'bounded', 'high', 'protected'])
const HIGH_KINDS = new Set([
  'identity-change',
  'dietary-rule',
  'protected-rule',
  'budget-limit',
  'who-may-propose',
  'authority-profile',
])

export function classifyStakes(change = {}) {
  if (change.touchesProtected === true || change.kind === 'protected-rule') return 'protected'
  if (HIGH_KINDS.has(change.kind)) return 'high'
  if (change.withinAgreedBounds === true && isInt(change.amountCents) && change.amountCents >= 0)
    return change.amountCents === 0 ? 'routine' : 'bounded'
  if (change.withinAgreedBounds === true) return 'routine'
  return 'high' // unknown stakes escalate, never silently routine
}

// Authority profiles households can revise. A profile is data, not the
// designer's household baked in: tacit, separate-money and elder-led
// households are first-class shapes, each with an escape hatch.
export const PROFILES = Object.freeze({
  'shared-budget': {
    routineApprover: null,
    highApprover: 'named',
    secondHumanEqual: true,
    untypedCounts: true,
  },
  'separate-money': {
    routineApprover: null,
    highApprover: 'each-for-own',
    secondHumanEqual: true,
    untypedCounts: true,
  },
  'elder-led': {
    routineApprover: null,
    highApprover: 'named',
    secondHumanEqual: true,
    untypedCounts: true,
  },
  tacit: {
    routineApprover: null,
    highApprover: 'named',
    secondHumanEqual: true,
    untypedCounts: true,
  },
})

export function createAuthority({ members, profile = 'shared-budget' } = {}) {
  if (!Array.isArray(members) || members.length < 1) fail('members_invalid')
  if (!PROFILES[profile]) fail('profile_invalid')
  const byId = new Map()
  for (const m of members) {
    if (!m?.id || byId.has(m.id)) fail('members_invalid')
    // Every human is equal by default: propose rules, see the full
    // record, claim and fulfil. A guest interface is a downgrade that
    // must be explicit, time-boxed and visible — never the default.
    byId.set(m.id, {
      id: m.id,
      name: m.name ?? m.id,
      agentId: m.agentId ?? null, // second human needs no agent
      rights: {
        proposeRules: true,
        seeFullRecord: true,
        claim: true,
        fulfil: true,
        approveHigh: m.approveHigh === true,
      },
    })
  }
  if (![...byId.values()].some((m) => m.rights.approveHigh)) fail('approver_required')

  let currentProfile = profile
  let rulesRevision = 1
  const delegations = [] // {from,to,stakes,expiresAt,revoked}
  const approvals = [] // {by,stakes,at,kind}
  const ruleProposals = new Map()
  const conflicts = new Map()
  const effortConsent = new Map() // memberId -> {collect, purpose, expiresAt}
  const effort = new Map()
  const audit = []

  const member = (id) => {
    const m = byId.get(id)
    if (!m) fail('member_unknown')
    return m
  }
  const log = (type, detail) => audit.push({ seq: audit.length + 1, type, ...detail })

  function activeDelegation(to, stakes, at) {
    return delegations.find(
      (d) =>
        d.to === to &&
        !d.revoked &&
        (d.stakes === stakes || (d.stakes === 'high' && stakes === 'bounded')) &&
        (d.expiresAt == null || at == null || at < d.expiresAt),
    )
  }

  // Who must approve this change? Routine/bounded inside bounds: nobody
  // named. High/protected: a named human with the right, or a live
  // delegation for that stakes tier. Protected never delegates.
  function approvalRequirement(change = {}, at = null) {
    const stakes = classifyStakes(change)
    if (stakes === 'routine' || stakes === 'bounded')
      return { stakes, namedApproverRequired: false, reason: 'within agreed bounds' }
    return {
      stakes,
      namedApproverRequired: true,
      delegable: stakes !== 'protected',
      reason: `${stakes} stakes need a named human`,
    }
  }

  function approve({ by, change = {}, at = null } = {}) {
    const m = member(by)
    const req = approvalRequirement(change, at)
    if (req.namedApproverRequired) {
      const own = m.rights.approveHigh
      const delegated = req.delegable && activeDelegation(by, req.stakes, at)
      if (!own && !delegated) fail('approver_required')
      if (req.stakes === 'protected' && !own) fail('protected_not_delegable')
    }
    approvals.push({ by, stakes: req.stakes, kind: change.kind ?? null, at })
    log('approve', { by, stakes: req.stakes })
    return { ok: true, stakes: req.stakes, namedApproverRequired: req.namedApproverRequired }
  }

  // Approver role itself: delegation with expiry and review, like a
  // tolerance. Expired delegation approves nothing.
  function delegate({ from, to, stakes = 'high', expiresAt = null } = {}) {
    const f = member(from)
    member(to)
    if (!f.rights.approveHigh) fail('role_denied')
    if (stakes === 'protected') fail('protected_not_delegable')
    if (!STAKES.includes(stakes)) fail('stakes_invalid')
    const d = { from, to, stakes, expiresAt, revoked: false }
    delegations.push(d)
    log('delegate', { from, to, stakes, expiresAt })
    return clone(d)
  }
  function revokeDelegation({ from, to } = {}) {
    let n = 0
    for (const d of delegations)
      if (d.from === from && d.to === to && !d.revoked) {
        d.revoked = true
        n += 1
      }
    log('revoke-delegation', { from, to, revoked: n })
    return { ok: true, revoked: n }
  }

  // Bottleneck/blame audit: if one person approves (nearly) everything
  // over a window, surface it as a transfer of load, not compliance.
  function approverLoad({ window = null, threshold = 0.8, minApprovals = 5 } = {}) {
    const rows = window ? approvals.filter((a) => a.at != null && a.at >= window.from && a.at < window.to) : approvals
    const named = rows.filter((a) => a.stakes === 'high' || a.stakes === 'protected')
    const counts = {}
    for (const a of named) counts[a.by] = (counts[a.by] ?? 0) + 1
    const total = named.length
    const top = Object.entries(counts).sort((x, y) => y[1] - x[1])[0] ?? null
    const concentrated = total >= minApprovals && top && top[1] / total >= threshold
    return {
      totalNamedApprovals: total,
      counts,
      concentrated,
      transferFlag: concentrated
        ? {
            memberId: top[0],
            share: top[1] / total,
            note: 'one person is carrying approval load because the protocol routes it there; review delegation/expiry',
          }
        : null,
    }
  }

  // Open rule proposals: proposing is a human right, not only an agent
  // right. Non-approvers propose; enactment follows stakes. Context
  // changes (new child, guest, carer, separation, income change) are
  // triggers to re-open rules, so founding judgement cannot freeze.
  const CONTEXT_TRIGGERS = Object.freeze([
    'new-child',
    'guest-or-carer-joins',
    'member-leaves',
    'income-change',
    'dietary-change',
    'separate-money-change',
  ])
  function proposeRule({ by, proposalId, change = {}, note = null } = {}) {
    const m = member(by)
    if (!m.rights.proposeRules) fail('role_denied')
    if (!proposalId || ruleProposals.has(proposalId)) fail('proposal_invalid')
    const p = {
      proposalId,
      by,
      change: clone(change),
      stakes: classifyStakes(change),
      note,
      status: 'proposed',
      baseRevision: rulesRevision,
    }
    ruleProposals.set(proposalId, p)
    log('propose-rule', { by, proposalId, stakes: p.stakes })
    return clone(p)
  }
  function enactRule({ by, proposalId, at = null } = {}) {
    const p = ruleProposals.get(proposalId)
    if (!p || p.status !== 'proposed') fail('proposal_not_open')
    if (p.baseRevision !== rulesRevision) fail('stale_revision')
    approve({ by, change: p.change, at }) // stakes gate enactment
    p.status = 'enacted'
    p.enactedBy = by
    rulesRevision += 1
    log('enact-rule', { by, proposalId, rulesRevision })
    return { ok: true, rulesRevision, stakes: p.stakes }
  }
  function contextChange(trigger) {
    if (!CONTEXT_TRIGGERS.includes(trigger)) fail('trigger_invalid')
    log('context-change', { trigger })
    return {
      trigger,
      action: 're-open household rules for proposal by any human; founding rules are not frozen',
      rulesRevision,
    }
  }

  // Claim conflicts: freeze the contested item, proceed with the rest,
  // preserve both claims with provenance, hand back a conversation —
  // never arbitration by confidence, recency or who usually wins. The
  // default while disagreeing is declared per instance in advance
  // (not-buying is usually safer; a birthday deadline can flip it).
  // Unresolved conflicts expire visibly; timeout never resolves them
  // into whoever the default favoured.
  function openConflict({ conflictId, itemId, claims, declaredDefault = 'not-buy', expiresAt = null } = {}) {
    if (!conflictId || conflicts.has(conflictId)) fail('conflict_invalid')
    if (!Array.isArray(claims) || claims.length < 2) fail('claims_invalid')
    for (const c of claims) member(c.by)
    if (!['not-buy', 'buy-deadline'].includes(declaredDefault)) fail('default_invalid')
    const c = {
      conflictId,
      itemId,
      claims: clone(claims),
      declaredDefault,
      expiresAt,
      status: 'frozen',
      resolution: null,
    }
    conflicts.set(conflictId, c)
    log('conflict-frozen', { conflictId, itemId, declaredDefault })
    return {
      ...clone(c),
      contestedItem: 'frozen',
      restOfBasket: 'proceeds',
      handback: 'conversation, not arbitration',
    }
  }
  function resolveConflict({ conflictId, by, outcome } = {}) {
    const c = conflicts.get(conflictId)
    if (!c || c.status !== 'frozen') fail('conflict_not_open')
    member(by)
    // Only a claimant (or any equal human in conversation) resolves;
    // the system never picks a winner itself.
    if (!c.claims.some((x) => x.by === by)) fail('role_denied')
    c.status = 'resolved-by-conversation'
    c.resolution = { by, outcome }
    log('conflict-resolved', { conflictId, by })
    return clone(c)
  }
  function expireConflicts(at) {
    const expired = []
    for (const c of conflicts.values())
      if (c.status === 'frozen' && c.expiresAt != null && at >= c.expiresAt) {
        c.status = 'expired-unresolved' // visible, not auto-resolved
        expired.push(c.conflictId)
        log('conflict-expired-unresolved', { conflictId: c.conflictId })
      }
    return { expired, note: 'expiry is visibility, not resolution into the default' }
  }

  // Effort measurement: surveillance-adjacent even without a score.
  // Consent per person, purpose limit, asymmetric visibility (own
  // detail; household sees transfer flags, never league tables), data
  // expiry, and a real do-not-collect option. If it cannot be kept
  // from becoming a ranking, do not collect it.
  function setEffortConsent({ memberId, collect, purpose = 'rebalance-work', expiresAt = null } = {}) {
    member(memberId)
    if (collect === true && purpose !== 'rebalance-work') fail('purpose_not_allowed')
    effortConsent.set(memberId, { collect: collect === true, purpose, expiresAt })
    if (collect !== true) effort.delete(memberId) // do-not-collect deletes, not just hides
    log('effort-consent', { memberId, collect: collect === true })
    return { memberId, collect: collect === true, purpose: collect === true ? purpose : null }
  }
  function recordEffort({ memberId, minutes = 0, interruptions = 0, at = null } = {}) {
    member(memberId)
    const consent = effortConsent.get(memberId)
    if (!consent?.collect) return { recorded: false, reason: 'no consent: do not collect' }
    if (consent.expiresAt != null && at != null && at >= consent.expiresAt) {
      effort.delete(memberId)
      return { recorded: false, reason: 'consent expired; data deleted' }
    }
    const e = effort.get(memberId) ?? { minutes: 0, interruptions: 0, actions: 0 }
    e.actions += 1
    if (isInt(minutes) && minutes > 0) e.minutes += minutes
    if (isInt(interruptions) && interruptions > 0) e.interruptions += interruptions
    effort.set(memberId, e)
    return { recorded: true }
  }
  function effortViewFor(memberId) {
    member(memberId)
    // Own detail only. No ranking, no composite, no other person's row.
    return {
      memberId,
      own: effort.get(memberId) ? clone(effort.get(memberId)) : null,
      collected: effortConsent.get(memberId)?.collect === true,
    }
  }
  function householdEffortFlags({ thresholdShare = 0.75, minActions = 8 } = {}) {
    const rows = [...effort.entries()]
    const total = rows.reduce((s, [, e]) => s + e.actions, 0)
    if (total < minActions) return { flags: [], note: 'too little consented data; no flag, no ranking' }
    const flags = rows
      .filter(([, e]) => e.actions / total >= thresholdShare)
      .map(([memberId, e]) => ({
        memberId,
        share: e.actions / total,
        note: 'transfer flag for rebalancing conversation; not a contribution score',
      }))
    return { flags, ranking: null }
  }

  // Escape hatch: untyped messages still count, "just handle it" is a
  // one-off without standing permission, and profiles are revisable by
  // the people bearing their cost (high stakes, named approver).
  function untypedMessage({ by, text } = {}) {
    member(by)
    if (typeof text !== 'string' || !text.trim()) fail('text_invalid')
    log('untyped', { by })
    return { ok: true, counts: true, typed: false, text: text.slice(0, 500) }
  }
  function justHandleIt({ by, task } = {}) {
    member(by)
    log('just-handle-it', { by, task: String(task ?? '').slice(0, 200) })
    return { ok: true, standingPermissionCreated: false, scope: 'this task only' }
  }
  function reviseProfile({ by, profile: next, at = null } = {}) {
    if (!PROFILES[next]) fail('profile_invalid')
    approve({ by, change: { kind: 'authority-profile' }, at })
    currentProfile = next
    log('revise-profile', { by, profile: next })
    return { ok: true, profile: currentProfile }
  }

  // The audit question underneath, permanently: who is carrying more
  // because the protocol exists? Stopped-carrying vs started-carrying.
  function carryingAudit({ before = {}, after = {} } = {}) {
    const ids = new Set([...Object.keys(before), ...Object.keys(after)])
    return [...ids].map((memberId) => ({
      memberId,
      before: before[memberId] ?? null,
      after: after[memberId] ?? null,
      question: 'carrying more because the protocol exists, or less?',
    }))
  }

  return {
    approvalRequirement,
    approve,
    delegate,
    revokeDelegation,
    approverLoad,
    proposeRule,
    enactRule,
    contextChange,
    openConflict,
    resolveConflict,
    expireConflicts,
    setEffortConsent,
    recordEffort,
    effortViewFor,
    householdEffortFlags,
    untypedMessage,
    justHandleIt,
    reviseProfile,
    carryingAudit,
    profile: () => currentProfile,
    rightsOf: (id) => clone(member(id).rights),
    rulesRevision: () => rulesRevision,
    audit: () => clone(audit),
  }
}
