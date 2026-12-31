# Basket collaboration cycle (experiment)

Simulation only, fictional data. No identity service, no multi-host sync,
no checkout/payment, no live prices, no allergen-safety claim.

Plain example: Parent A's agent hears "olive oil Saturday, don't buy
rice". Parent B has no agent and adds nappies by hand. A deal appears
for the olive oil. The hold wins, both milk requests stay visible and
are never summed, only a named human approver approves the exact total
at the revision they saw, and a missing ledger event shows as a gap.

## Built / specified now

- **Named human authority + shared household rules** — members have
  roles (approver/contributor/observer); agents are delegates of a
  member and can propose, never approve. Household rules (protected
  items, who protected them, exact-total approval) are revisioned;
  only a named human approver changes them, at the current revision.
- **Basket instances with explicit closure** — weekly, event or other
  bounded instances carry purpose, participants, temporary budget and
  category caps, deadline, sequenced ledger, and close/archive.
  Closing with open items requires explicitly accepting the unresolved
  list; archiving expires contributor access to their own part only.
- **Claims, releases, holds, fulfilment** — claim ≠ hold ≠ approval.
  Duplicate claims are retained as a visible conflict, never summed.
  A released claim reopens the need. Holds block proposals until the
  holder or an approver releases them. In-kind fulfilment records no
  fake price.
- **Typed messages, revision-bound approvals** — closed message
  catalogue (`MESSAGE_TYPES`); every instance message carries
  `expectedRevision` and an idempotency key; approval binds proposal,
  exact total and proposal revision. Prose is never approval.
- **Concurrent budget/approval handling** — revision checks serialise
  approvers (second approval at a stale revision is rejected), then
  budget and category-cap checks stop the re-read approval from
  over-committing.
- **Effort by individual** — minutes, interruptions and actions per
  named person. No composite score, so load cannot hide in an average.
- **Second human without a second agent** — `agentId` is optional for
  every member; a human acting directly has the same typed messages.

## Simulated (`simulations.mjs`, scored by dimension)

Private-information leakage (private tier, constraint-only rule with
hidden reason, budget hidden from contributors); missing/unreported
commitments (withheld ledger event = sequence gap, duplicates flagged);
approval revocation and agent disconnection (budget released, agent
proposals expire, human commitments stand); synthetic birthday party
(duplicate claim, late release, contributor cannot approve, explicit
closure, archive access expiry); single-agent vs two-sided outcomes
(hold prevents duplicate, one grouped ask, effort by person);
concurrent budget approvals.

Run: `node --test experiments/collaboration/collaboration.test.mjs`
or `node experiments/collaboration/demo.mjs`.

## Deferred, deliberately

Generalised multi-host synchronisation; default veto windows (veto
exists as a typed message, no default window is imposed); universal
completeness guarantees (sequence gaps are detectable, a commitment
never entered cannot be proved); shared private spending; dedicated
travel/gifting/care features (instance kinds are labels, not surfaces);
Basket-operated identity infrastructure (host authenticates actors).

Graduation gate: real-household or independent-host evidence that this
reduces duplicates/mental load without transferring work to one person,
plus core entry/types/errors/docs and Bradley's explicit promote
decision. Review: 28 Feb 2027 — promote, extend once with reason, or
archive.
