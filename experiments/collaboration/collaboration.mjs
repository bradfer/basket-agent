// Basket collaboration cycle (experiment, synthetic only).
//
// Plain example: two parents, one weekly shop. Parent A's agent hears
// "olive oil Saturday, don't buy rice". Parent B, with no agent at all,
// adds nappies by hand. A deal appears for the olive oil. The hold must
// win, both milk requests must stay visible (never summed), only a named
// human approver may approve the exact total at the revision they saw,
// and a missing ledger event must show as a gap, not silence.
//
// Boundaries: no identity service (the host authenticates actors), no
// multi-host sync, no payment/checkout, no live prices, no allergen
// claim. Money is integer cents. Silence never authorises.

const ROLES = new Set(['approver', 'contributor', 'observer'])
const TIERS = new Set(['private', 'household', 'constraint-only'])
export const MESSAGE_TYPES = Object.freeze([
  'open-instance',
  'update-rules',
  'request',
  'hold',
  'release-hold',
  'claim',
  'release-claim',
  'propose-basket',
  'approve',
  'veto',
  'revoke-approval',
  'fulfil',
  'exception',
  'close-instance',
  'archive-instance',
  'disconnect-agent',
])

const fail = (code) => {
  throw Error(code)
}
const isInt = (x) => Number.isSafeInteger(x)
const clone = (x) => structuredClone(x)

function checkActorShape(actor) {
  if (!actor || !['human', 'agent'].includes(actor.kind)) fail('actor_invalid')
  if (typeof actor.memberId !== 'string' || !actor.memberId) fail('actor_invalid')
  if (actor.kind === 'agent' && (typeof actor.agentId !== 'string' || !actor.agentId))
    fail('actor_invalid')
}

export function createCollaboration({ householdId, members, rules = {} } = {}) {
  if (typeof householdId !== 'string' || !householdId) fail('household_invalid')
  if (!Array.isArray(members) || !members.length) fail('members_invalid')
  const byId = new Map()
  for (const m of members) {
    if (!m?.id || !m?.name || !ROLES.has(m.role) || byId.has(m.id)) fail('members_invalid')
    // A second human needs no agent: agentId is optional for every member.
    byId.set(m.id, { id: m.id, name: m.name, role: m.role, agentId: m.agentId ?? null })
  }
  if (![...byId.values()].some((m) => m.role === 'approver')) fail('approver_required')

  const householdRules = {
    revision: 1,
    protectedItems: [...(rules.protectedItems ?? [])],
    // item -> memberId who protected it; only they (or any approver if
    // unassigned) may approve a basket touching it.
    protectedBy: { ...(rules.protectedBy ?? {}) },
    approval: 'exact-total',
  }
  const instances = new Map()
  const effort = new Map([...byId.keys()].map((id) => [id, { minutes: 0, interruptions: 0, actions: 0 }]))
  const disconnectedAgents = new Set()
  const seenKeys = new Map() // idempotencyKey -> {fingerprint, result}

  function member(actor) {
    checkActorShape(actor)
    const m = byId.get(actor.memberId)
    if (!m) fail('actor_unknown')
    if (actor.kind === 'agent') {
      if (m.agentId !== actor.agentId) fail('agent_not_delegate')
      if (disconnectedAgents.has(actor.agentId)) fail('agent_disconnected')
    }
    return m
  }
  const ROLE_RANK = { observer: 0, contributor: 1, approver: 2 }
  function roleIn(inst, m) {
    const r = Object.prototype.hasOwnProperty.call(inst.participants, m.id)
      ? inst.participants[m.id]
      : m.role
    // Instance roles may only narrow, never widen, the global role.
    return ROLE_RANK[r] <= ROLE_RANK[m.role] ? r : m.role
  }
  function recordEffort(memberId, msg) {
    const e = effort.get(memberId)
    e.actions += 1
    if (isInt(msg.effortMinutes) && msg.effortMinutes > 0) e.minutes += msg.effortMinutes
    if (msg.interruption === true) e.interruptions += 1
  }
  function append(inst, msg, summary) {
    inst.revision += 1
    const event = {
      seq: inst.ledger.length + 1,
      revision: inst.revision,
      type: msg.type,
      actor: { kind: msg.actor.kind, memberId: msg.actor.memberId },
      at: msg.at ?? null,
      summary,
    }
    inst.ledger.push(event)
    return event
  }
  function getInstance(msg) {
    const inst = instances.get(msg.instanceId)
    if (!inst) fail('instance_unknown')
    if (msg.expectedRevision !== inst.revision) fail('stale_revision')
    if (['closed', 'archived'].includes(inst.status) && msg.type !== 'archive-instance')
      fail('instance_closed')
    return inst
  }
  function needItem(inst, itemId, actorMember = null) {
    const item = inst.items.get(itemId)
    // Private items are invisible and unactionable to non-owners;
    // unknown-or-private answer identically (no existence oracle).
    if (!item || (item.tier === 'private' && actorMember && item.ownerId !== actorMember.id))
      fail('item_unknown')
    return item
  }

  function dispatch(msg) {
    if (!msg || !MESSAGE_TYPES.includes(msg.type)) fail('message_type_invalid')
    if (typeof msg.idempotencyKey !== 'string' || !msg.idempotencyKey) fail('idempotency_required')
    const fingerprint = JSON.stringify({ ...msg, effortMinutes: undefined, interruption: undefined })
    const prior = seenKeys.get(msg.idempotencyKey)
    if (prior) {
      if (prior.fingerprint !== fingerprint) fail('idempotency_conflict')
      return { ...clone(prior.result), replayed: true }
    }
    const m = member(msg.actor)
    const p = msg.payload ?? {}
    let result

    switch (msg.type) {
      case 'open-instance': {
        if (m.role === 'observer') fail('role_denied')
        if (!p.instanceId || instances.has(p.instanceId)) fail('instance_invalid')
        if (!isInt(p.budgetCents) || p.budgetCents < 0) fail('budget_invalid')
        const participants = {}
        for (const [id, role] of Object.entries(p.participants ?? {})) {
          if (!byId.has(id) || !ROLES.has(role)) fail('participants_invalid')
          // No self-promotion: an opener cannot grant approver (or any
          // wider role) than the member's global role.
          const rank = { observer: 0, contributor: 1, approver: 2 }
          if (rank[role] > rank[byId.get(id).role]) fail('participants_invalid')
          participants[id] = role
        }
        const inst = {
          id: p.instanceId,
          kind: p.kind ?? 'weekly',
          purpose: p.purpose ?? '',
          status: 'open',
          revision: 0,
          budgetCents: p.budgetCents,
          categoryCaps: { ...(p.categoryCaps ?? {}) },
          deadline: p.deadline ?? null,
          participants,
          items: new Map(),
          proposals: new Map(),
          committedCents: 0,
          committedByCategory: Object.create(null),
          ledger: [],
          unresolvedAtClose: null,
        }
        instances.set(inst.id, inst)
        const ev = append(inst, msg, `opened ${inst.kind} instance`)
        result = { ok: true, instanceId: inst.id, revision: inst.revision, seq: ev.seq }
        break
      }
      case 'update-rules': {
        // Shared household rules: named human approver only, revision-bound.
        if (msg.actor.kind !== 'human' || m.role !== 'approver') fail('role_denied')
        if (p.expectedRulesRevision !== householdRules.revision) fail('stale_revision')
        if (Array.isArray(p.protectedItems)) householdRules.protectedItems = [...p.protectedItems]
        if (p.protectedBy) householdRules.protectedBy = { ...p.protectedBy }
        householdRules.revision += 1
        result = { ok: true, rulesRevision: householdRules.revision }
        break
      }
      case 'disconnect-agent': {
        if (msg.actor.kind !== 'human') fail('role_denied')
        const target = byId.get(p.memberId)
        if (!target?.agentId) fail('agent_unknown')
        if (m.id !== target.id && m.role !== 'approver') fail('role_denied')
        disconnectedAgents.add(target.agentId)
        // Agent proposals expire; human claims/approvals stand.
        let expired = 0
        for (const inst of instances.values())
          for (const prop of inst.proposals.values())
            if (prop.status === 'proposed' && prop.proposedByAgent === target.agentId) {
              prop.status = 'expired'
              expired += 1
            }
        result = { ok: true, disconnected: target.agentId, expiredProposals: expired }
        break
      }
      default: {
        const inst = getInstance(msg)
        const role = roleIn(inst, m)
        if (role === 'observer' && msg.type !== 'exception') fail('role_denied')

        if (msg.type === 'request') {
          if (!p.itemId || inst.items.has(p.itemId)) fail('item_invalid')
          const tier = p.tier ?? 'household'
          if (!TIERS.has(tier)) fail('tier_invalid')
          inst.items.set(p.itemId, {
            id: p.itemId,
            label: p.label ?? p.itemId,
            quantity: p.quantity ?? 1,
            category: p.category ?? 'general',
            tier,
            ownerId: m.id,
            // Constraint-only: rule visible, reason never stored in shared view.
            constraint: tier === 'constraint-only' ? (p.constraint ?? null) : null,
            reason: tier === 'private' ? (p.reason ?? null) : null,
            status: 'needed',
            claims: [],
            hold: null,
            requestedBy: m.id,
          })
          const ev = append(inst, msg, `requested ${p.itemId}`)
          result = { ok: true, revision: inst.revision, seq: ev.seq }
        } else if (msg.type === 'hold') {
          const item = needItem(inst, p.itemId, m)
          if (item.hold) fail('already_held')
          item.hold = { by: m.id, until: p.until ?? null, note: p.note ?? null }
          item.status = 'held'
          const ev = append(inst, msg, `held ${p.itemId}`)
          result = { ok: true, revision: inst.revision, seq: ev.seq }
        } else if (msg.type === 'release-hold') {
          const item = needItem(inst, p.itemId, m)
          if (!item.hold) fail('not_held')
          if (item.hold.by !== m.id && role !== 'approver') fail('role_denied')
          item.hold = null
          item.status = 'needed'
          const ev = append(inst, msg, `released hold ${p.itemId}`)
          result = { ok: true, revision: inst.revision, seq: ev.seq }
        } else if (msg.type === 'claim') {
          const item = needItem(inst, p.itemId, m)
          if (item.hold) fail('item_held')
          if (item.status === 'fulfilled') fail('item_fulfilled')
          // Duplicate claims are retained as a visible conflict, never summed.
          const duplicate = item.claims.some((c) => c.status === 'active')
          item.claims.push({ by: m.id, status: 'active', expires: p.expires ?? null })
          item.status = duplicate ? 'claim-conflict' : 'claimed'
          const ev = append(inst, msg, `claimed ${p.itemId}${duplicate ? ' (conflict)' : ''}`)
          result = { ok: true, revision: inst.revision, seq: ev.seq, conflict: duplicate }
        } else if (msg.type === 'release-claim') {
          const item = needItem(inst, p.itemId, m)
          const claim = item.claims.find((c) => c.by === m.id && c.status === 'active')
          if (!claim) fail('claim_unknown')
          claim.status = 'released'
          const active = item.claims.filter((c) => c.status === 'active')
          item.status = active.length > 1 ? 'claim-conflict' : active.length ? 'claimed' : 'needed'
          const ev = append(inst, msg, `released claim ${p.itemId}`)
          result = { ok: true, revision: inst.revision, seq: ev.seq, reopened: active.length === 0 }
        } else if (msg.type === 'propose-basket') {
          if (!p.proposalId || inst.proposals.has(p.proposalId)) fail('proposal_invalid')
          if (!Array.isArray(p.lines) || !p.lines.length) fail('proposal_invalid')
          let total = 0
          const byCategory = Object.create(null)
          const seenLines = new Set()
          for (const line of p.lines) {
            if (seenLines.has(line.itemId)) fail('duplicate_line')
            seenLines.add(line.itemId)
            const item = needItem(inst, line.itemId, m)
            if (item.hold) fail('item_held')
            if (['fulfilled', 'claim-conflict'].includes(item.status)) fail('item_not_proposable')
            if (!isInt(line.amountCents) || line.amountCents < 0) fail('amount_invalid')
            total += line.amountCents
            byCategory[item.category] = (byCategory[item.category] ?? 0) + line.amountCents
          }
          if (!isInt(p.totalCents) || p.totalCents !== total) fail('total_mismatch')
          inst.proposals.set(p.proposalId, {
            id: p.proposalId,
            lines: clone(p.lines),
            totalCents: total,
            byCategory,
            status: 'proposed',
            proposedBy: m.id,
            proposedByAgent: msg.actor.kind === 'agent' ? msg.actor.agentId : null,
            proposalRevision: inst.revision + 1,
            expires: p.expires ?? null,
          })
          const ev = append(inst, msg, `proposed basket ${p.proposalId} ${total}c`)
          result = { ok: true, revision: inst.revision, seq: ev.seq, totalCents: total }
        } else if (msg.type === 'approve') {
          // Agents propose, named humans approve. Contributors never approve.
          if (msg.actor.kind !== 'human' || role !== 'approver') fail('role_denied')
          const prop = inst.proposals.get(p.proposalId)
          if (!prop || prop.status !== 'proposed') fail('proposal_not_open')
          if (p.totalCents !== prop.totalCents) fail('total_mismatch')
          if (p.proposalRevision !== prop.proposalRevision) fail('stale_revision')
          for (const line of prop.lines) {
            const item = needItem(inst, line.itemId, m)
            if (item.hold) fail('item_held')
            if (householdRules.protectedItems.includes(item.id)) {
              const protector = householdRules.protectedBy[item.id]
              if (protector && protector !== m.id) fail('protected_approver_required')
            }
          }
          // Concurrent budget handling: revision check above serialises
          // approvers; this check stops the second, re-read approval
          // from over-committing the instance budget or a category cap.
          if (inst.committedCents + prop.totalCents > inst.budgetCents) fail('budget_exceeded')
          for (const [cat, amt] of Object.entries(prop.byCategory)) {
            const cap = inst.categoryCaps[cat]
            if (cap !== undefined && (inst.committedByCategory[cat] ?? 0) + amt > cap)
              fail('category_cap_exceeded')
          }
          prop.status = 'approved'
          prop.approvedBy = m.id
          inst.committedCents += prop.totalCents
          for (const [cat, amt] of Object.entries(prop.byCategory))
            inst.committedByCategory[cat] = (inst.committedByCategory[cat] ?? 0) + amt
          const ev = append(inst, msg, `approved ${p.proposalId} ${prop.totalCents}c`)
          result = { ok: true, revision: inst.revision, seq: ev.seq, committedCents: inst.committedCents }
        } else if (msg.type === 'veto') {
          if (msg.actor.kind !== 'human' || role !== 'approver') fail('role_denied')
          const prop = inst.proposals.get(p.proposalId)
          if (!prop || prop.status !== 'proposed') fail('proposal_not_open')
          prop.status = 'vetoed'
          prop.vetoedBy = m.id
          const ev = append(inst, msg, `vetoed ${p.proposalId}`)
          result = { ok: true, revision: inst.revision, seq: ev.seq }
        } else if (msg.type === 'revoke-approval') {
          if (msg.actor.kind !== 'human' || role !== 'approver') fail('role_denied')
          const prop = inst.proposals.get(p.proposalId)
          if (!prop || prop.status !== 'approved') fail('proposal_not_approved')
          if (prop.lines.some((l) => needItem(inst, l.itemId).status === 'fulfilled'))
            fail('already_fulfilled')
          prop.status = 'revoked'
          inst.committedCents -= prop.totalCents
          for (const [cat, amt] of Object.entries(prop.byCategory))
            inst.committedByCategory[cat] -= amt
          const ev = append(inst, msg, `revoked approval ${p.proposalId}`)
          result = { ok: true, revision: inst.revision, seq: ev.seq, committedCents: inst.committedCents }
        } else if (msg.type === 'fulfil') {
          const item = needItem(inst, p.itemId, m)
          if (item.status === 'fulfilled') fail('item_fulfilled')
          if (item.hold) fail('item_held')
          if (p.amountCents !== undefined && p.amountCents !== null &&
              (!isInt(p.amountCents) || p.amountCents < 0)) fail('amount_invalid')
          const claim = item.claims.find((c) => c.status === 'active')
          const inApproved = [...inst.proposals.values()].some(
            (prop) => prop.status === 'approved' && prop.lines.some((l) => l.itemId === item.id),
          )
          if (!claim && !inApproved) fail('not_committed')
          if (claim && claim.by !== m.id && role !== 'approver') fail('role_denied')
          item.status = 'fulfilled'
          item.fulfilledBy = m.id
          item.fulfilment = {
            amountCents: isInt(p.amountCents) ? p.amountCents : null, // in-kind stays null, never a fake price
            inKind: p.inKind === true,
            receiptRef: p.receiptRef ?? null,
          }
          if (claim) claim.status = 'fulfilled'
          const ev = append(inst, msg, `fulfilled ${p.itemId}`)
          result = { ok: true, revision: inst.revision, seq: ev.seq }
        } else if (msg.type === 'exception') {
          const ev = append(inst, msg, `exception: ${String(p.note ?? '').slice(0, 200)}`)
          result = { ok: true, revision: inst.revision, seq: ev.seq }
        } else if (msg.type === 'close-instance') {
          if (msg.actor.kind !== 'human' || role !== 'approver') fail('role_denied')
          const open = [...inst.items.values()]
            .filter((i) => ['needed', 'claimed', 'claim-conflict', 'held'].includes(i.status))
            .map((i) => i.id)
          if (open.length && p.acceptUnresolved !== true) fail('instance_has_open_items')
          inst.unresolvedAtClose = open
          inst.status = 'closed'
          const ev = append(inst, msg, `closed instance (${open.length} unresolved)`)
          result = { ok: true, revision: inst.revision, seq: ev.seq, unresolved: open }
        } else if (msg.type === 'archive-instance') {
          if (msg.actor.kind !== 'human' || role !== 'approver') fail('role_denied')
          if (inst.status !== 'closed') fail('instance_not_closed')
          inst.status = 'archived'
          const ev = append(inst, msg, 'archived instance; contributor access expires')
          result = { ok: true, revision: inst.revision, seq: ev.seq }
        } else {
          fail('message_type_invalid')
        }
      }
    }
    recordEffort(m.id, msg)
    seenKeys.set(msg.idempotencyKey, { fingerprint, result: clone(result) })
    return result
  }

  function viewFor(instanceId, memberId) {
    const inst = instances.get(instanceId)
    if (!inst) fail('instance_unknown')
    const m = byId.get(memberId)
    if (!m) fail('actor_unknown')
    const role = roleIn(inst, m)
    if (inst.status === 'archived' && role !== 'approver') {
      // Contributor access expires at archive; they keep only their own part.
      return {
        instanceId,
        status: inst.status,
        ownContributions: [...inst.items.values()]
          .filter((i) => i.fulfilledBy === memberId)
          .map((i) => ({ itemId: i.id, fulfilment: clone(i.fulfilment) })),
      }
    }
    const items = [...inst.items.values()]
      .filter((i) => i.tier !== 'private' || i.ownerId === memberId)
      .map((i) => ({
        id: i.id,
        label: i.tier === 'constraint-only' && i.ownerId !== memberId ? i.id : i.label,
        quantity: i.quantity,
        category: i.category,
        tier: i.tier,
        constraint: i.constraint,
        status: i.status,
        hold: i.hold ? { by: i.hold.by, until: i.hold.until } : null,
        claims: i.claims.filter((c) => c.status === 'active').map((c) => c.by),
        // reason is private-tier only and already filtered to the owner.
        ...(i.tier === 'private' ? { reason: i.reason } : {}),
      }))
    return {
      instanceId,
      kind: inst.kind,
      status: inst.status,
      revision: inst.revision,
      budgetCents: role === 'approver' ? inst.budgetCents : null,
      committedCents: role === 'approver' ? inst.committedCents : null,
      items,
      proposals: [...inst.proposals.values()].map((pr) => ({
        id: pr.id,
        // Total redacted when any line is private to someone else:
        // a single-private-item total would leak its price.
        totalCents: pr.lines.some((l) => {
          const it = inst.items.get(l.itemId)
          return it?.tier === 'private' && it.ownerId !== memberId
        })
          ? null
          : pr.totalCents,
        status: pr.status,
        proposalRevision: pr.proposalRevision,
      })),
    }
  }

  return {
    dispatch,
    viewFor,
    rules: () => clone(householdRules),
    ledger: (instanceId) => {
      const inst = instances.get(instanceId)
      if (!inst) fail('instance_unknown')
      return clone(inst.ledger)
    },
    // Effort by individual: minutes, interruptions, actions. No composite
    // score, so load cannot hide inside an average.
    effortReport: () =>
      [...effort.entries()].map(([memberId, e]) => ({ memberId, name: byId.get(memberId).name, ...e })),
    exportHousehold: () => ({
      householdId,
      members: [...byId.values()].map(clone),
      rules: clone(householdRules),
      instances: [...instances.values()].map((inst) => ({
        id: inst.id,
        kind: inst.kind,
        status: inst.status,
        revision: inst.revision,
        committedCents: inst.committedCents,
        ledger: clone(inst.ledger),
      })),
      effort: [...effort.entries()].map(([memberId, e]) => ({ memberId, ...e })),
    }),
  }
}

// Completeness check: a withheld commitment shows as a sequence gap.
// This proves the shown record is complete relative to its sequence; it
// cannot prove a commitment was ever entered (deferred, by design).
export function verifySequence(events) {
  const gaps = []
  const duplicates = []
  const seen = new Set()
  let max = 0
  for (const e of events) {
    if (seen.has(e.seq)) duplicates.push(e.seq)
    seen.add(e.seq)
    if (e.seq > max) max = e.seq
  }
  for (let s = 1; s <= max; s += 1) if (!seen.has(s)) gaps.push(s)
  return { complete: gaps.length === 0 && duplicates.length === 0, gaps, duplicates, max }
}
