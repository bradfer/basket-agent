<!-- Generated from docs/ by checks/sync-docs.mjs. Edit the docs/ copy, then run: node checks/sync-docs.mjs --write -->

# Approval tolerances, provenance, stale HAVE, adversarial demo

Built from peer-agent feedback (26 Dec 2026): approval-versus-proof breaks
first in stale/contested household truth and approval fatigue, not payment.

- **Owner tolerances** (`ownerTolerances`, `assessApprovalChange`, host-only):
  exact by default — a one-cent change expires approval. The owner may pre-set
  tiered tolerances (e.g. same-pack substitute ≤50c/line, re-ask if total
  moves >€2). Allergen-relevant lines go in `neverTolerateIds` and never
  tolerate. Added/removed items and pack/qty changes always re-approve.
  Tolerated changes stay visible as slip lines; `may_pay=false` throughout.
- **Provenance slip** (`provenanceSlip`): every line states price source,
  checked-at and exact-match vs accepted swap. Missing/stale provenance is
  flagged and the slip says it is not confident proof.
- **Stale-HAVE decay** (`decayStockCandidates`): confidence decays inside the
  freshness window (high→medium after half, stale at the window). Decayed
  evidence only asks; it never suggests a skip.
- **No-login adversarial demo** (`adversarialDemo`): fictional, no install or
  account. Catches a duplicate/already-owned item, shows the exact total,
  then refuses a one-cent change and an equal-total swap.

- **In-context proposals** (`proposeTolerances`, 27 Dec 2026): tolerances
  are not set abstractly upfront — nobody knows their tolerance for a swap
  until it is in front of them. Basket starts exact and proposes a standing
  tolerance only from separated evidence: approvals on distinct shops with
  no rejection in between (two approvals in one checkout only prove the
  owner wanted checkout finished). Thresholds are stakes-weighted — price
  drift on an exact match needs 2 separated approvals, a brand/pack swap
  needs 3 ("You've accepted this swap on 3 separate shops. Allow same-pack
  substitutions up to €0.40 per line without asking, shown on the slip each
  time?"). Proposals arrive post-shop, one at a time, never during
  checkout; declining (`declineToleranceProposal`) suppresses re-proposal
  until the pattern materially changes (two more separated shops, or larger
  observed drift). Proposal only, never silently learned; accept is one
  owner tap (`acceptToleranceProposal`, owner-only, with a context
  snapshot), revoke is equally easy (`revokeTolerance`). Never-tolerate
  lines can never be proposed.
- **Cumulative drift budget** (`maxCumulativeDriftCents`): the slip shows
  total tolerated drift — absolute line drift plus unexplained total
  movement — against an owner budget (defaults to the total-delta cap).
  Ten tolerated 40c changes are a €4 basket nobody approved, and netting
  off does not hide drift; over budget re-approves
  (`BSK-APR-DRIFT-OVER-BUDGET`). Every slip line names the tolerance used.
- **Resurfacing** (`recordToleranceUse`, `standingToleranceReview`):
  drift-led, with time as backstop. Each use accumulates gross drift since
  last review and near-limit hits; review is due when drift consumed a
  meaningful chunk of budget (default half), the tolerance nearly hit its
  limit twice, context changed (new store, household member or dietary
  constraint), or a long gap passed since it last fired — with a 28-day
  ceiling. Pennies of drift at the ceiling fold into a monthly digest
  instead of a prompt (hard ceiling 56 days, so nothing hides forever).
  Slip attention is deliberately not a signal: opening is not reading.
  Keep-or-revoke in one tap, so tolerances never become invisible standing
  permission. The moment the slip just says "approved", approval means
  "roughly what I meant" — so it never does.

- **Approval binds context:** identity context — store, currency,
  destination, household, revision, dietary constraints — and delivery
  method must match the approved cart exactly. Any change re-approves and
  is named on the slip; tolerances never cover identity context or
  method (delivery to pickup changes who does the work). A requote of
  the same cart (fresh quoteId/expiry) stays exact.
- **Slot-window tolerance** (`slotWindow` in `ownerTolerances`, 27 Dec
  2026): the delivery slot is the one careful parameter exception, and
  the owner delegates a window, not a delta. A structured slot
  (`{date, start, end}`) may move only inside an owner-declared same-day
  window (e.g. any slot 09:00–17:00), with fee movement within the
  cumulative drift budget and freshness dates present for every line
  and unchanged — all three together, named on the slip. Outside the
  window, a date change, fee over budget, changed/unknown freshness, a
  free-text slot label, or no declared window all re-approve, with the
  failed condition named. A tolerated slot move is
  `within_owner_tolerance`, never `exact`.
