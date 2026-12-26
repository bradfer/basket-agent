# Debug diary

One entry per real failure: symptom → repro → root cause → fix → eval case
added → lesson. Target 20 entries by ~26 Mar 2027. Rules: no entry without
an eval case (or a stated reason why not); frontier eval failures get entries
too; root-cause words are Bradley's to own — agents may draft structure.

Template:

```
## DD-000 · YYYY-MM-DD · BSK-XXX-CODE
Symptom: …
Repro: eval case id / command
Root cause: … (mechanism, not "bug in code")
Fix: PR #… / commit
Eval added: case id + tier (must fail before fix, pass after)
Lesson: one line that can be said unaided
```

## DD-001 · 2026-12-26 · BSK-INP-NESTED-PAYMENT-FIELD
Symptom: A payment field buried inside a policy item, quote line or cart
(e.g. `items[0].cardNumber`, `lines[0].cvv`, `cart.may_pay=true`) was not
rejected by schema validation that only checked the top level. Found by the
24 Dec security review, not by a user.
Repro: eval cases ADV-01…ADV-05, ADV-10 (`node evals/runner.mjs`).
Root cause: validation trusted shape at the boundary it could see and
treated nested objects as opaque. Authority/payment fields are exactly the
fields an attacker buries deepest, so depth is where the check matters most.
Fix: PR #12 — nested `additionalProperties:false` at every level, recursive
payment-field rejection, input size caps. Merged locally on
`work/rel04-pr12` after REL-04; capabilities regenerated.
Eval added: ADV-01…ADV-05 (adversarial, blocking), ADV-10 (unknown nested
field). These fail on pre-PR-#12 code and pass after.
Lesson: "Validate recursively or not at all — the dangerous field is never
the one at the top."

## DD-002 · 2026-12-26 · BSK-APR-STALE-REVISION
Symptom: Approving a cart does not increment the household revision, while
request/resolve/revoke/consume do. A stale actor holding the pre-approval
revision is not fenced out by the approval itself. Known gap from the
security review; still open.
Repro: eval case FRONT-01 (frontier, tracked, non-blocking).
Root cause: approve was modelled as recording state, not as a state
transition — but it changes what a later consume may do, so it must move the
revision like every other transition.
Fix: not yet. Eval written before the fix, per plan: FRONT-01 must turn
green in the PR that increments revision on approve, and this entry gets
its fix line then.
Eval added: FRONT-01 (frontier until fixed, then promote to core).
Lesson: "Every transition that changes what is allowed must move the
version, including the quiet ones."

## DD-003 · 2026-12-26 · BSK-HST-JOURNAL-QUARANTINE
Symptom: Release/capability drift: the published capability catalogue and
the code disagreed (PR #12 blocked on REL-04), so hosts could discover a
surface that did not match what the code enforced. Observability had the
same shape of gap — decisions were journalled, but there was no end-to-end
trace, no failure taxonomy, and no scenario eval set to catch regressions.
Repro: `git status` on `work/rel04-pr12` shows regenerated
`capabilities.json` differing from the committed catalogue; before E-01…E-08
there was no `evals/` report to quote at all.
Root cause: generated artefacts and claims were updated by hand, separately
from the code they describe. Anything maintained separately drifts.
Fix: REL-04 first, then PR #12 rebased on it (existing sequence, not
duplicated); E-01…E-08 add the trace schema, reason-code taxonomy, eval
harness with a blocking gate, approval timeline, host-sim tier,
`evals/HISTORY.md` and this diary. Release notes must carry the eval report
and dataset version; public claims may only quote a tagged report.
Eval added: CORE-01…CORE-18, ADV-01…ADV-12, FRONT-01…FRONT-06, HST-01…HST-10
(dataset 2026-12-26.1; frontier 2/6 honestly tracked).
Lesson: "If the proof is maintained separately from the product, it will
drift from the product."

## DD-004 · 2026-12-26 · BSK-STK-LOW-CONFIDENCE
Symptom: Fridge-photo candidates could have become skips on host vision
confidence alone; two photos of the same item could have summed quantities.
Repro: eval cases CORE-STK-01…04, ADV-STK-01…04, HST-11…15.
Root cause: ingestion evidence quality is weaker than list evidence, so it
needs its own gate before it may touch the existing stock journal.
Fix: F-01..F-07 candidate schema, owner-confirm bridge, BSK-STK codes,
use-first calendar prompts, opt-in meal-gap fence, consent/forget scope.
Eval added: dataset 2026-12-26.2 stock cases; frontier vision accuracy
tracked honestly (FRONT-STK-01).
Lesson: "Weak evidence expires into a question, never a skip."

## DD-005 · 2026-12-26 · BSK-STK-PACK-ASSUMED
Symptom: Real stock-note test exposed six gaps: no staples profile, vague
Tesco bag sizes with nowhere to land, no photo confidence grouping,
use-first prompts without a meal plan, no list generation, thin pilot
metrics.
Repro: spoken stock note 26 Dec 2026; eval CORE-STK-05..09, ADV-STK-05/06,
HST-16..18 (dataset 2026-12-26.3).
Root cause: F-01..F-07 built the safety gate for stock evidence but not the
household loop around it (staples, assumptions, plan, list, measurement).
Fix: G-01..G-06 in staples.mjs — consent-gated staples, labelled pack
assumptions that cannot cover, photo show/confirm/ask flow, template
use-first meal plan, provenance list generation (unknown = question),
pilot metrics with insufficient-evidence flag. Runner bug found by eval:
metrics input `candidates` is a count, not an array; guarded.
Eval added: dataset 2026-12-26.3; 239 tests, core 27/27, adversarial
18/18, host-sim 18/18 simulated, frontier 3/8, guardrails 0.
Lesson: "A safety gate without the household loop is a demo, not a product."
