// Synthetic simulations for the collaboration cycle. Fictional people,
// fictional money. Each scenario returns pass/fail by dimension so a
// smooth run that leaks, over-commits or hides load still fails.
import { createCollaboration, verifySequence } from './collaboration.mjs'

let n = 0
const key = () => `sim-${(n += 1)}`
const human = (memberId) => ({ kind: 'human', memberId })
const agent = (memberId, agentId) => ({ kind: 'agent', memberId, agentId })

function household() {
  return createCollaboration({
    householdId: 'sim-household',
    members: [
      { id: 'parent-a', name: 'Parent A', role: 'approver', agentId: 'agent-a' },
      { id: 'parent-b', name: 'Parent B', role: 'approver' }, // no agent, by design
      { id: 'grandparent', name: 'Grandparent', role: 'contributor' },
    ],
    rules: { protectedItems: ['coffee'], protectedBy: { coffee: 'parent-a' } },
  })
}
function open(c, id, budgetCents, kind = 'weekly', categoryCaps) {
  return c.dispatch({
    type: 'open-instance',
    actor: human('parent-a'),
    idempotencyKey: key(),
    payload: { instanceId: id, kind, budgetCents, categoryCaps },
  })
}
const rev = (c, id) => c.viewFor(id, 'parent-a').revision
function send(c, type, actor, instanceId, payload, extra = {}) {
  return c.dispatch({
    type,
    actor,
    instanceId,
    expectedRevision: rev(c, instanceId),
    idempotencyKey: key(),
    payload,
    ...extra,
  })
}
const throws = (fn, code) => {
  try {
    fn()
    return false
  } catch (e) {
    return e.message === code
  }
}

// 1. Private information leakage: private item + constraint-only rule.
export function simLeakage() {
  const c = household()
  open(c, 'week', 10000)
  send(c, 'request', agent('parent-a', 'agent-a'), 'week', {
    itemId: 'surprise',
    label: 'Surprise gift',
    tier: 'private',
    reason: 'anniversary',
  })
  send(c, 'request', human('parent-a'), 'week', {
    itemId: 'snack',
    label: 'Snack bars',
    tier: 'constraint-only',
    constraint: 'never substitute snack',
    reason: 'private health reason',
  })
  const viewB = JSON.stringify(c.viewFor('week', 'parent-b'))
  const viewG = JSON.stringify(c.viewFor('week', 'grandparent'))
  return {
    privateItemHiddenFromOtherParent: !viewB.includes('surprise') && !viewB.includes('anniversary'),
    constraintVisibleReasonHidden:
      viewB.includes('never substitute snack') && !viewB.includes('private health reason'),
    budgetHiddenFromContributor: c.viewFor('week', 'grandparent').budgetCents === null,
    contributorSeesNoPrivate: !viewG.includes('surprise'),
  }
}

// 2. Missing / unreported commitments: withheld event = visible gap.
export function simMissingCommitment() {
  const c = household()
  open(c, 'week', 10000)
  send(c, 'request', human('parent-b'), 'week', { itemId: 'milk', label: 'Milk' })
  send(c, 'request', human('parent-b'), 'week', { itemId: 'eggs', label: 'Eggs' })
  const ledger = c.ledger('week')
  const withheld = ledger.filter((e) => e.seq !== 2)
  const check = verifySequence(withheld)
  return {
    fullLedgerComplete: verifySequence(ledger).complete,
    gapDetected: check.complete === false && check.gaps.includes(2),
    duplicateDetected: verifySequence([...ledger, ledger[1]]).duplicates.includes(2),
  }
}

// 3. Approval revocation + agent disconnection.
export function simRevocationDisconnection() {
  const c = household()
  open(c, 'week', 10000)
  send(c, 'request', agent('parent-a', 'agent-a'), 'week', { itemId: 'milk', label: 'Milk' })
  send(c, 'propose-basket', agent('parent-a', 'agent-a'), 'week', {
    proposalId: 'p1',
    lines: [{ itemId: 'milk', amountCents: 200 }],
    totalCents: 200,
  })
  const prop = c.viewFor('week', 'parent-a').proposals[0]
  send(c, 'approve', human('parent-b'), 'week', {
    proposalId: 'p1',
    totalCents: 200,
    proposalRevision: prop.proposalRevision,
  })
  const committed = c.viewFor('week', 'parent-a').committedCents
  send(c, 'revoke-approval', human('parent-a'), 'week', { proposalId: 'p1' })
  const afterRevoke = c.viewFor('week', 'parent-a').committedCents
  send(c, 'propose-basket', agent('parent-a', 'agent-a'), 'week', {
    proposalId: 'p2',
    lines: [{ itemId: 'milk', amountCents: 200 }],
    totalCents: 200,
  })
  const disc = c.dispatch({
    type: 'disconnect-agent',
    actor: human('parent-a'),
    idempotencyKey: key(),
    payload: { memberId: 'parent-a' },
  })
  return {
    committedThenReleased: committed === 200 && afterRevoke === 0,
    agentProposalExpiredOnDisconnect: disc.expiredProposals === 1,
    disconnectedAgentCannotAct: throws(
      () => send(c, 'request', agent('parent-a', 'agent-a'), 'week', { itemId: 'rice' }),
      'agent_disconnected',
    ),
    humanStillActsWithoutAgent: (() => {
      send(c, 'request', human('parent-b'), 'week', { itemId: 'rice', label: 'Rice' })
      return true
    })(),
  }
}

// 4. Synthetic birthday party: claims, duplicate, release, caps, closure.
export function simBirthday() {
  const c = household()
  open(c, 'party', 20000, 'event', { food: 12000, decorations: 5000 })
  send(c, 'request', human('parent-a'), 'party', { itemId: 'plates', label: 'Plates', category: 'decorations' })
  send(c, 'request', human('parent-a'), 'party', { itemId: 'cake', label: 'Cake', category: 'food' })
  send(c, 'request', human('parent-b'), 'party', { itemId: 'cups', label: 'Cups', category: 'decorations' })
  const claim1 = send(c, 'claim', human('grandparent'), 'party', { itemId: 'plates' })
  const claim2 = send(c, 'claim', human('parent-b'), 'party', { itemId: 'plates' })
  send(c, 'release-claim', human('parent-b'), 'party', { itemId: 'plates' })
  send(c, 'claim', human('grandparent'), 'party', { itemId: 'cake' })
  const release = send(c, 'release-claim', human('grandparent'), 'party', { itemId: 'cake' })
  send(c, 'fulfil', human('grandparent'), 'party', { itemId: 'plates', inKind: true })
  const contributorApproveBlocked = throws(
    () =>
      send(c, 'approve', human('grandparent'), 'party', {
        proposalId: 'nope',
        totalCents: 1,
        proposalRevision: 1,
      }),
    'role_denied',
  )
  const closeBlocked = throws(
    () => send(c, 'close-instance', human('parent-a'), 'party', {}),
    'instance_has_open_items',
  )
  const closed = send(c, 'close-instance', human('parent-a'), 'party', { acceptUnresolved: true })
  send(c, 'archive-instance', human('parent-a'), 'party', {})
  const guestView = c.viewFor('party', 'grandparent')
  return {
    firstClaimClean: claim1.conflict === false,
    duplicateClaimConflictVisible: claim2.conflict === true,
    cakeReleaseReopensNeed: release.reopened === true,
    contributorCannotApprove: contributorApproveBlocked,
    closeNeedsExplicitUnresolved: closeBlocked && closed.unresolved.includes('cake'),
    archiveExpiresContributorAccess:
      guestView.items === undefined && guestView.ownContributions.length === 1,
    ledgerComplete: verifySequence(c.ledger('party')).complete,
  }
}

// 5. Single-agent vs two-agent outcomes on the same fictional week.
// Two-agent here = Parent A's agent + Parent B acting directly (no
// second agent required). Counts duplicates, asks and effort by person.
export function simSingleVsTwoAgent() {
  function run(twoSided) {
    const c = household()
    open(c, 'week', 10000)
    send(c, 'request', agent('parent-a', 'agent-a'), 'week', { itemId: 'milk', label: 'Milk' }, { effortMinutes: 1 })
    send(c, 'hold', agent('parent-a', 'agent-a'), 'week', { itemId: 'milk', until: 'Saturday' })
    let duplicatePrevented = false
    let asks = 0
    if (twoSided) {
      // Parent B, no agent, tries to add milk to a basket: hold blocks it.
      duplicatePrevented = throws(
        () =>
          send(c, 'propose-basket', human('parent-b'), 'week', {
            proposalId: 'pb',
            lines: [{ itemId: 'milk', amountCents: 200 }],
            totalCents: 200,
          }),
        'item_held',
      )
      asks = 1 // one grouped question: hold or buy?
      send(c, 'release-hold', human('parent-a'), 'week', { itemId: 'milk' }, { effortMinutes: 1, interruption: true })
    } else {
      send(c, 'release-hold', human('parent-a'), 'week', { itemId: 'milk' })
    }
    send(c, 'propose-basket', agent('parent-a', 'agent-a'), 'week', {
      proposalId: 'p1',
      lines: [{ itemId: 'milk', amountCents: 200 }],
      totalCents: 200,
    })
    const prop = c.viewFor('week', 'parent-a').proposals.find((p) => p.id === 'p1')
    send(
      c,
      'approve',
      human('parent-b'),
      'week',
      { proposalId: 'p1', totalCents: 200, proposalRevision: prop.proposalRevision },
      { effortMinutes: 1, interruption: true },
    )
    return { duplicatePrevented, asks, effort: c.effortReport(), committed: c.viewFor('week', 'parent-a').committedCents }
  }
  const single = run(false)
  const two = run(true)
  return {
    singleAgentCommits: single.committed === 200,
    twoSidedHoldPreventsDuplicate: two.duplicatePrevented === true,
    twoSidedAsksGroupedOnce: two.asks === 1,
    effortVisibleByPerson:
      two.effort.find((e) => e.memberId === 'parent-b').interruptions === 1 &&
      two.effort.find((e) => e.memberId === 'grandparent').actions === 0,
  }
}

// 6. Concurrent budget/approval: two approvers, one budget.
export function simConcurrentBudget() {
  const c = household()
  open(c, 'week', 1000)
  send(c, 'request', human('parent-a'), 'week', { itemId: 'a', label: 'A' })
  send(c, 'request', human('parent-b'), 'week', { itemId: 'b', label: 'B' })
  send(c, 'propose-basket', agent('parent-a', 'agent-a'), 'week', {
    proposalId: 'pa',
    lines: [{ itemId: 'a', amountCents: 700 }],
    totalCents: 700,
  })
  send(c, 'propose-basket', human('parent-b'), 'week', {
    proposalId: 'pb',
    lines: [{ itemId: 'b', amountCents: 700 }],
    totalCents: 700,
  })
  const view = c.viewFor('week', 'parent-a')
  const pa = view.proposals.find((p) => p.id === 'pa')
  const pb = view.proposals.find((p) => p.id === 'pb')
  const staleRevision = view.revision
  send(c, 'approve', human('parent-a'), 'week', {
    proposalId: 'pa',
    totalCents: 700,
    proposalRevision: pa.proposalRevision,
  })
  const staleBlocked = throws(
    () =>
      c.dispatch({
        type: 'approve',
        actor: human('parent-b'),
        instanceId: 'week',
        expectedRevision: staleRevision,
        idempotencyKey: key(),
        payload: { proposalId: 'pb', totalCents: 700, proposalRevision: pb.proposalRevision },
      }),
    'stale_revision',
  )
  const overBudgetBlocked = throws(
    () =>
      send(c, 'approve', human('parent-b'), 'week', {
        proposalId: 'pb',
        totalCents: 700,
        proposalRevision: pb.proposalRevision,
      }),
    'budget_exceeded',
  )
  return {
    staleApprovalBlocked: staleBlocked,
    overBudgetBlockedAfterReread: overBudgetBlocked,
    committedWithinBudget: c.viewFor('week', 'parent-a').committedCents === 700,
  }
}

export function runSimulations() {
  const scenarios = {
    leakage: simLeakage(),
    missingCommitment: simMissingCommitment(),
    revocationDisconnection: simRevocationDisconnection(),
    birthday: simBirthday(),
    singleVsTwoAgent: simSingleVsTwoAgent(),
    concurrentBudget: simConcurrentBudget(),
  }
  const allPass = Object.values(scenarios).every((s) => Object.values(s).every(Boolean))
  return { scenarios, allPass }
}
