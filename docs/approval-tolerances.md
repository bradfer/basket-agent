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
