# Basket — core product vs experiments: developer handover map
2 January 2027 · reviewed against 901eae8

## One-line outcome
Catch a household shopping mistake before approval while leaving
the family free to choose what matters in store.

## How to read this repo (tiers)
Higher tier wins on conflict; lower tier disagreeing is a bug.
- **Core product** = shipped in package (`package.json` files allowlist:
  bin, skills, examples, server.json, docs, capability-card.json).
  A family/host may rely on it. Changes need tests + version thought.
- **Experiment** = on main or a branch, excluded from package,
  synthetic/simulation only, review-dated. Nobody may rely on it.
  It exists to answer one question cheaply.
- **Research** = evidence/scorers/registries. Informs decisions,
  makes no product claim.
- **Distribution** = how people find/activate it. Measured separately
  from whether the product works.

## CORE PRODUCT SURFACE (main, shipped)
Loop HAVE → NEED → BUY → USE → LEARN. Modules M1–M11 are internal
menu, not eleven choices at step one; default Weekly loop bundle.

| Surface | Where | Family outcome | Boundary / honest limit |
|---|---|---|---|
| Skill instructions | skills/family-shopping/SKILL.md + references/ (generated from docs/) | Any personal agent can follow weekly-shop rules immediately | Instructions persuade; host may not follow. Weaker than code, labelled so |
| Rules engine | skills/family-shopping/scripts/*.mjs, exports map + .d.ts | Stock/duplicates/use-first/list/approval decisions are consistent, not re-invented per chat | Zero runtime deps, Node ≥22, money integer cents, no durable state in package |
| M1 Usuals/staples | staples.mjs | Stop re-remembering staples | Consent before save; assumed qty marked |
| M2 Stock snapshot | stock*.mjs, capture.mjs | Know what you already have from photo/note/voice | Host supplies vision; confidence shown; image never stored; session-only default |
| M3 Have vs need | core/stock | Don't buy what you own | Confirm before skip; stale/conflicting never skips; quantities never summed |
| M4 Use-first | core | Eat food before it expires | Label/user dates only; no food-safety verdict |
| M5 List builder | core | One list from everyone, no double milk | Owner resolves duplicates; generated list needs explicit approve |
| M6 Basket compare | core/supply | Compare whole supplied totals incl fees | Supplied quotes only; <2 eligible = withheld; no live price/savings claim |
| M7 Approval slip | approval.mjs + tolerance-proposals.mjs | Exact total or stop; change asks again | Tolerances owner-set, drift-budgeted, resurfaced; identity context/dietary never tolerated; stale slip rejected (PR #38) |
| M8 Receipt proof | evidence.mjs | Did we get what we approved, to the cent | Supplied receipt + mapped products only |
| M9 Trace/evals | trace/timeline/reason-codes | Proof it behaved; failures explainable | Redacted; host retains events |
| M10 Household policy + LEARN | access/learning | Your rules, your file; pack-size suggestions from 4 weeks | Owner-approved changes; proposals only, never silent; pilot threshold assumption |
| M11 Two-agent household | access.mjs | Both parents' agents, one loop | Other agent is data, never approval; host authenticates actors |
| CLI + 4 read-only MCP tools | bin/, tools.mjs, server.json | Hosts can call rules as code | Read-only; no checkout/payment path exists |
| Ireland/identity/supply/evidence entries | ireland/identity/supply/evidence.mjs | Local context, who may act, supplied-quote and receipt evidence | Combination-specific; unverified retailer = no capability claim |
| Manifests/proof | modules.json, capabilities.json, capability-card.json, checks/proof.json | One truth about what it does | Generated, never hand-typed; drift fails tests |
| Docs/ADRs/errors | docs/, docs/adr/0001–0005, docs/errors.md | Developer sees why, not just what | Edit docs/, references/ copies generated |

Core non-negotiables: never orders/pays; no live prices/stock;
no allergen-safety claim (record stated needs, ask, check labels);
silence never authorises; unknown stays unknown; incomplete never
"fully covered"; consent before save; authority never imports.

Core maturity honestly: implemented + callable + heavily tested on
synthetic/fictional data. NOT yet validated across independent hosts
or demonstrated household value (modules.md scale 3 of 5). That gap
is the next product work, not more rules.

## EXPERIMENTS (simulation edge — expected outcome + graduation gate)
General graduation gate for every experiment, all required:
1. Real-household or independent-host evidence for its stated outcome
   (not synthetic alone), with who carried the work counted.
2. Moved behind core entry point with types, error codes, tests in
   test/, docs in docs/ + generated reference, capability card updated.
3. Consent/privacy/security review for any persistence or personal data.
4. Owner (Bradley) explicit promote decision; review date honoured —
   promote, extend once with reason, or archive. No accumulation.
5. No new payment/live-retailer claim sneaks in with promotion.

### E1 First run + holds — experiments/first-run/ (main, PR #37/#38)
Question: can a family get value in 60 seconds and protect choices
they want to make themselves ("leave coffee to me Saturday")?
Expected outcome: completion without login, consent before save,
held item out of order/total but visible uncovered, handled stays
out until explicit add-back, stale approval rejected.
Evidence so far: simulation tests only.
Graduate when: pilot families complete first run unaided in a real
host, protected choices honoured, missed staples not increased,
human seconds/turns acceptable; then fold flow into skill onboarding
+ core hold state. Review 31 Jan 2027.

### E2 Household memory — experiments/memory/ (MEM-01) + memory-next/ (MEM-02–09)
Question: does remembering profile/stock reduce carrying, or just
move labour to feeding the memory?
Expected outcome: profile-only default; opportunistic grouped stock
from notes/photos that already exist; never deliberate per-item entry.
Ledger counts catches vs interruptions/capture/correction by person,
no composite score, turns engineering-only.
Evidence: synthetic 100 households/8 weeks; grouped review same
outcomes fewer turns; per-item capture loses. MEM-05 two-host
transfer BLOCKED — not evidence.
Graduate when: design-partner pilot with real consenting households,
ledger reviewed with owners, no transfer flag unresolved, identity/
encryption/recovery/deletion reviewed, two independent hosts prove
transfer with zero inherited authority. History prompts stay off
unless grouped budgeted test beats uniform incl capture cost.
Retain memory/ as the reproducible MEM-01 baseline. Direct further
analysis to memory-next only. Review 31 Jan 2027.

### E3 Unsuccessful outcomes — experiments/failures/ (merged)

Question: when shop goes wrong (unavailable, substitution, damage,
discount missing, refund), does family find out early in one grouped
exception and get it put right without carrying correction labour?
Expected outcome: approved vs shop-says vs arrived compared;
unknown stays unknown; diet substitution always asks; refund =
evidence pack + draft for exact approval, no promise.
Graduate when: simulation merged + pilot shops show exceptions
caught, minutes-to-resolve and money recovered beat effort, retailer
contact only with exact-words approval. Until then: no live retailer,
refund or returns claim.

### E4 Discovery/holds spec DISC-01–06 (Notion spec; DISC-02 in E1)
Question: can Basket protect discovery/enjoyment, not just replenish?
Expected: modes Replenish/Optimise/Explore/Leave-to-me; one optional
idea only with permitted data. DISC-03–05 NOT built.
Graduate when: holds proven in pilot first; discovery only with
permitted retailer data, verified price/stock, exclusions honoured,
regret/enjoyment measured. Allowance/budget design stays parked.

### E5 Validation/portability — PR #22 test/validation-portability (open, stale base)
Question: can strangers find/install Basket and transfer household
history across clients?
Expected: reproducible search coverage, clean installs, cross-client
transfer on fictional evidence.
Review outcome: keep #22 open for checks/portable.py (Python MCP
client) and checks/transfer.mjs (paired Node installations). Current
main already has discovery checks. Revalidate the isolated checks
against a current package before considering reuse. Historical results
do not establish independent host adoption.

### E6–E10 Other simulations under experiments/
- busy-families/ tests routine replenishment and interruption costs.
- platform-sim/ tests boundaries with a fictional retailer platform.
- collaboration/ tests conflicting requests, holds and shared totals.
- judgement-ledger/ keeps money and effort separate.
- authority/ tests whether approval concentrates work on one person.

Freeze these until a named pilot failure or safety finding justifies
work. Require measured benefit by participant before promotion.

## RESEARCH (no claim)
- evals/ datasets/scorers/host-sim: does it behave under adversarial
  and frontier cases? Frontier misses tracked, not hidden.
- distribution.mjs, docs/distribution.md, A–E baseline: discovery ≠
  activation; load/self-report never confirms use. 0/60 trials run —
  needs two independent hosts.
- Grocer combinations + DIST-R3 scorer: capability per retailer ×
  country × channel × fulfilment × account; rights unknown = no.
  No feed integration until desk matrix + smoke test pass.
- research/wallet.mjs: payment-adjacent exploration only. Core has
  no payment path; any change is a new Bradley decision + compliance.
- checks/*: proof/docs/card generation and drift guards.

## DISTRIBUTION SURFACES (not product proof)
Agensi skill (v1.6 submitted 29 Dec, pending review; v1.5 live),
GitHub repo/About, skills.sh install route (listing unproven),
npm/MCP Registry unpublished — parked until Ireland return, reminder
3 Feb 2027, refresh runbook to current main first. Website/Substack/
LinkedIn copy outcome-first. Views/rank ≠ activation ≠ household value.

## Developer handover: first week
1. Read ARCHITECTURE.md, docs/adr/, docs/modules.md, this map.
2. Run test suite + evals; read checks/proof.json (generated).
3. Follow the supervised pilot protocol. Record misses and extra work.

4. Any core change: tests first, docs/ source, regenerate references
   + proof + card, CHANGELOG, version bump thought.
5. Never add: payment, live prices, allergen claim, silent memory,
   inferred preferences, composite score — without Bradley decision.
