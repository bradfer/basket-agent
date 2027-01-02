# Change record

## Unreleased · Documentation

Added the household decision principle and competition walkthrough. Aligned the overview, distribution guidance, pilot and contributor review. No changes to runtime, pricing or permissions.

Added a single documentation index and automated guide coverage and link
checks. Clarified internal pilot scope and labelled historical guidance.
No runtime changes. Revert this documentation commit to restore the prior layout.

## Unreleased · 2 January 2027

Household approval now increments revision. Hosts must use the returned
revision for subsequent changes and revoke before direct replacement.
Audited rooms can opt into redacted decision traces. CI verifies proof
and generated documentation. See ADR 0002 before upgrading.

## Unreleased · 30 December 2026

### Discoverability and distribution
README, package metadata and skill description rewritten for household,
developer, search-engine and personal-agent discovery; natural-language
request examples; eight consolidated discovery guides and a machine-readable
discovery audit; 30-request discovery evaluation (simulated, not third-party
agent testing). No payment or authorisation boundary changed, no retailer
integration or unverified compatibility claimed. GitHub repository
description/topics still need owner-side update (connector has no repo
metadata tool).

## Unreleased · 29 December 2026

### Repository audit fixes
Proof counts single-sourced in `checks/proof.json` and regenerated from
a real run (`checks/update-proof.mjs`, CI drift check); shared docs
single-sourced in `docs/` with generated skill references
(`checks/sync-docs.mjs`); Prettier formatting + zero-dependency lint;
`.d.ts` declarations for public exports and an error-code contract
(`docs/errors.md`); `ARCHITECTURE.md` tier map (Product / Experiment /
Research), ADRs, CONTRIBUTING/SECURITY/CODEOWNERS/PR template;
standing-tolerance proposals split into `tolerance-proposals.mjs`
(behaviour unchanged); `time.mjs` home for date helpers; `.gitignore`
no longer blanket-ignores data fixtures. No framework, no database,
zero runtime dependencies preserved.

## Unreleased · 27 December 2026

### DIST-R3 · combination registry, rights checklist, scorer
Grocer capability is recorded per combination (retailer x country x
channel x fulfilment x account state) in `evals/grocer-combinations.json`
(schema `basket.grocer-combination.v1`, validator
`checks/grocer-combinations.mjs`): unverified entries claim no
capabilities, every entry carries the seven-question rights checklist
(compare/cache/display/retain/redistribute/agent-output/marketing;
unknown means no), evidence and recheck date. Irish grocers seeded
unverified; BasketWatch/Pepesto candidate shortlisting only, no feed
integration or live prices. `checks/dist-r3-scorer.mjs` scores
grocer-selection trials under the pre-registered rubric (complete
usable quote within max(€1, 1%), reversal only beyond margin, automatic
failures, activation/performance/specificity split), never pooled with
DIST-R1/R2 A-E. M6 slip totals now carry evidence grade
`checkout-verified`; catalogue-indicative prices shortlist, never win.
Docs: `docs/grocer-combinations.md`. Host-only, may_pay=false.

### Slot-window tolerance · identity vs parameter context
Context splits in two: identity context (store, currency, destination,
household, dietary constraints, revision) and delivery method sit
outside tolerances, always. The delivery slot is the one careful
parameter exception — the owner delegates a window, not a delta
(`slotWindow` in `ownerTolerances`): a structured slot may move only
inside a declared same-day window, fee movement within the cumulative
drift budget, freshness dates present for every line and unchanged,
all three together and named on the slip. Outside window, date change,
fee over budget, changed/unknown freshness, free-text slot or no
declared window re-approve with the failed condition named. Proof
counts updated to 277 tests. Host-only, may_pay=false.

### Approval binds context, not just lines and total
`assessApprovalChange` now requires store, currency, destination,
household, revision, method and slot to match the approved cart exactly;
any change is a `context_change` breach that re-approves and is named on
the slip. Tolerances never cover context. A requote of the same cart
(fresh quoteId/expiry) stays exact. This closes the gap where an
identical-lines cart at another store/currency/revision assessed as
`exact`, contradicting the capability card claim. Proof counts updated
to 276 tests. Host-only, may_pay=false.

### Tolerance refinements · separated, stakes-weighted, drift-led
Peer-agent pressure test applied: proposal evidence must be separated
(distinct shops, no rejection between; same-shop repeats count once),
thresholds stakes-weighted (price drift 2, brand/pack swap 3), proposals
post-shop only and one at a time, decline suppression until the pattern
materially changes (`declineToleranceProposal`,
`BSK-APR-TOLERANCE-DECLINED`). Resurfacing is drift-led with a 28-day
ceiling: meaningful budget consumption, repeated near-limit hits,
context change (store/household/dietary) and long gaps resurface early;
pennies fold into a monthly digest with a 56-day hard ceiling. Host-only,
allergen never-tolerate unchanged, may_pay=false.

### Capability card, trust pack, install verification
Canonical machine-readable `capability-card.json` at the root (schema
`basket.capability-card.v1`): job, triggers/non-triggers, the three modes
(instruction-guided skill, 4 MCP tools, 11 host modules), prerequisites,
permissions, data handling, aliases, install routes, dated proof and limits.
Generated from `package.json`/`server.json`/`SKILL.md`/`modules.json`/
`capabilities.json` by `checks/capability-card.mjs`; consistency tests fail
on drift between card, manifests, skill description and the README/PUBLISHING
trust blocks. Compact trust blocks added to README and PUBLISHING (pinned
0.4.0, Apache-2.0, no dependencies, permissions, data policy, dated
test/eval counts, limits). `docs/install-verification.md` records the
clean-environment evidence: skills CLI audited and pinned
(`skills@1.12.2`, telemetry disabled) installing `family-shopping` identical
to the repository copy, MCP stdio smoke test, and time-to-first-fictional-
result steps. No runtime, tool, permission or public-metadata change;
may_pay=false unchanged.

### Language stack · plug in the rules, keep the judgement
"Plug in judgement, not prompts" demoted to brand thesis (it never said who
does what at step one, and risked implying judgement is outsourced). Product
headline everywhere: "Add tested weekly-shop rules to the agent you already
use"; primary action Add Basket (default Weekly shop: on, M1–M11 under
Customise), secondary Try the fictional shop; trust line "Plug in the rules.
Keep the judgement." README gains step-one Add Basket onboarding (compatibility/
mode honesty, agent-led setup + fictional self-test, conversational household
setup, first result, natural repeat activation; manual setup labelled honestly
where no one-tap route exists). Skill catalogue description is now intent-led
with near-miss boundaries. Package/server/publishing/distribution copy aligned.
Agensi baseline freeze unchanged: no submission until best_for/rank/payload
captured. No runtime, tool or permission change; may_pay=false unchanged.

### In-context tolerances, cumulative drift, resurfacing
Peer-feedback follow-up: tolerances are proposed in context after repeated
owner approvals (never set abstractly upfront, never silently learned,
never-tolerate lines never proposed), accept/revoke are one owner tap each,
the proof slip shows cumulative tolerated drift against an owner budget
(netting off does not hide it; over budget re-approves), and standing
tolerances resurface for review after repeated use or time. Host-only, no
new MCP tool, may_pay=false unchanged.

## Unreleased · 26 December 2026

### Positioning everywhere · have-need-use, plug in judgement
Reposition README, Skill, modules, household policy, prompt pack, package/server metadata, publishing and evaluation copy around HAVE → NEED → BUY → USE → LEARN for two working parents, modules M1–M11, compare as one supplied-quote module. Add diet/allergen direction: user-stated needs in household policy checked across the loop, ingredient-API checking as future core value, no allergen-safety claim today. No runtime, tool or permission change; may_pay=false unchanged.

## 0.2.0 candidate · 22 December 2026

### DIST-01 · Reproducible distribution checks

The 0.1.0 baseline passed 29 tests. Add ten fixed discovery searches, unavailable-result handling, package/manifest consistency and a single regression and installed MCP test command. No runtime tool change. Verify with `sh checks/verify.sh` on Node 22 and 24. Revert this commit to restore the previous workflow. Retain the search sets for comparable evaluations.

### IE-01 · Irish retailer snapshot import

Add the 0.2.0 host entry point and a synthetic three-store, two-agent end-to-end scenario. No retailer access or new MCP privilege. Store-specific IDs require trusted mappings. Reject invalid context, stale evidence and ambiguous matches. Calculated unit prices are for display. Corrected a test expectation after checking the fixture (€1.40 / 0.8 kg = €1.75/kg). Local verification passed 52 tests plus both installed-package checks. Roll back the package and manifest together to 0.1.0 if host integrations cannot import the new module.

### AUD-01 · Private household decision journal

Add an opt-in audited coordinator and exclusive local JSON Lines example. Preserve the original in-memory coordinator. Reject missing or asynchronous acknowledgements. Quarantine on write failure. Tests cover denial, retry, revocation, attempted injection, failed persistence, re-entry, changed cart and replay. Rollback means pausing audited sessions and reconciling any uncertain journal before reverting. Never fall back silently to unaudited actions.

### REL-01 · Pin public install and check the README path

The README now points to 0.2.0 source commit 2ec19220d95eadd5d6292090c137ed5e225b660a. Run both installed-package scenarios against this anonymous download on same-repo pushes. The previous stable download was b639b151704d94ebff97bf5d4c44c4d17de421f2. Coordinate the README, workflow and version if reverting.

| Iteration | Local tests | Installed scenarios | GitHub evidence |
| --- | ---: | --- | --- |
| DIST-01 | 31 | MCP | [Actions](https://github.com/bradfer/basket-agent/actions/runs/51019905604) |
| IE-01 | 52 | MCP, household | [Actions](https://github.com/bradfer/basket-agent/actions/runs/51020273354) |
| AUD-01 | 59 | MCP, household and journal | [Commit](https://github.com/bradfer/basket-agent/commit/2ec19220d95eadd5d6292090c137ed5e225b660a) |

## 0.3.0 candidate · 22 December 2026

### RCPT-01 · Reconcile final receipts

Add bounded, local, normalized TSV import for one final payment. Verify fees, order discounts, line totals and exact cents. Reject duplicate products, extra fields, guide orders and future receipts. No email access or raw receipt storage. Revert the receipt module additions and its installed tests together. The README remains pinned to stable 0.2.0 until release checks pass.

### VALUE-01 · Comparable basket analysis

Add an offline host API and basket-compare CLI. Separate signed historical and current-store differences. Withhold estimates for ineligible baskets and exclude guide prices, missing evidence and substitutions. A synthetic 329-cent result is not realised savings. Local checks passed 90 tests plus the installed package scenarios. Roll back the command and module together. No changes to MCP permissions.

### RCPT-02 · Reconciliation without a feed

Version 0.3.0 introduces standalone receipt validation and three unverified product references. Candidate mappings cannot enter comparisons. Feature branches check the documented stable pin and independently test their candidate package. Main also requires the pinned version to match package.json. Roll back the CLI and version metadata as a unit.

### REL-02 · 0.3.0 installation evidence

[Receipt reconciliation](https://github.com/bradfer/basket-agent/actions/runs/51022277760) ran 71 tests. [Comparable baskets](https://github.com/bradfer/basket-agent/actions/runs/51022519140) ran 90. [Standalone receipt check](https://github.com/bradfer/basket-agent/actions/runs/51022756767) ran 92. The release adds the receipt journey to anonymous download testing. Restore the full prior version at a23c926 via a revert PR if required. No change to the hosted service.

### QA-03 · Deterministic comparison sweep

Preserve the 1,000-case fee and evidence experiment in the regression suite. With no usual-store preference, compare against a separate minimum calculation. Expect 143 unavailable switching estimates, independently check historical arithmetic and never emit realised savings. Adds one regression test (93 total). No runtime change.

## 0.4.0 candidate · 22 December 2026

### CAP-01 · Local capture

Support simple digital text, PDFs and PNG/JPEG. Redact raw labels from output. Require independent host review and correct totals. Synthetic document fixtures run through the installed CLI and receipt parser. Disable capture on unsupported hosts. No remote upload.

### SUP-01 · Reviewed catalogue and snapshot connectors

Require reviewed native mappings, identical verified pack and matching GTIN with a valid check digit. Bound review validity to 90 days in this pilot. Retrieve checkout snapshots from host-configured HTTPS gateways. Exclude unavailable stores and never infer a missing baseline. Synthetic installed journey covers 48 mappings across three stores. No retailer credential or live data added.

## REL-04 · 0.4.0 candidate · 24 December 2026

- Keep the four public planning tools read-only. Catalogue 1.2 lists the host functions for stock, receipt capture, reviewed mappings, snapshot connections, checkout evidence and identity.
- Compare complete eligible checkouts with explicit evidence permissions and reconcile a selected quote against the final receipt. Household stock changes require a new list revision and fresh quotes.
- Host identity and document capture are experimental. No retailer connections, live wallet, payment or production identity service are bundled. Label and wallet experiments stay outside the package.
- Verify with sh checks/verify.sh and the anonymous pinned archive job. To roll back, revert the release changes together and restore the 0.3.0 download at d86a2ad77736e7b8afc294f6c3aa9056d009e950.

## 27 December · Household intelligence pilot

The reusable layer packages decision rules, evidence, exceptions and explicit human authority. Household intelligence is the current product. Groceries are the first application. The four public tools are unchanged. Module metadata now includes public host imports. M10 suggests versioned owner-reviewed changes. The independent trial protocol separates scripted tests, search exposure, agent choice and household outcomes. See docs/agent-trials.md. Disable learning by withholding consent. Revert the release commits together to restore the previous pin.
