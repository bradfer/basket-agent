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
  until it is in front of them. Basket starts exact; after the owner has
  approved the same kind of change repeatedly (default twice), it proposes
  a standing tolerance grounded in that experience ("You've accepted this
  swap 2 times. Allow same-pack substitutions up to €0.40 per line without
  asking, shown on the slip each time?"). Proposal only, never silently
  learned; accept is one owner tap (`acceptToleranceProposal`, owner-only),
  revoke is equally easy (`revokeTolerance`). Never-tolerate lines can
  never be proposed.
- **Cumulative drift budget** (`maxCumulativeDriftCents`): the slip shows
  total tolerated drift — absolute line drift plus unexplained total
  movement — against an owner budget (defaults to the total-delta cap).
  Ten tolerated 40c changes are a €4 basket nobody approved, and netting
  off does not hide drift; over budget re-approves
  (`BSK-APR-DRIFT-OVER-BUDGET`). Every slip line names the tolerance used.
- **Resurfacing** (`recordToleranceUse`, `standingToleranceReview`):
  standing tolerances are brought back for owner review after repeated use
  (default 8) or time (default 28 days), keep-or-revoke in one tap, so
  they never become invisible standing permission. The moment the slip
  just says "approved", approval means "roughly what I meant" — so it
  never does.
