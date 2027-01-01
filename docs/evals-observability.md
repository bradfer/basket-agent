# Evals & observability (E-01…E-08)

Basket's claim is approval + proof: a human approves an exact basket/total,
changes outside [owner tolerances](approval-tolerances.md) expire approval, and the receipt afterwards reconciles
cent-by-cent. This layer makes that claim evidence instead of copy.
**The trace is the product's receipt** — if Basket cannot show its working,
it has failed its own thesis.

Constraints held throughout: zero runtime dependencies, `may_pay=false`
everywhere, synthetic/supplied data only, no live retailer data, no real
household data, no paid observability/eval SaaS, no LLM-as-judge for safety
properties, no new public MCP tools for traces/evals (host-only surface).

## Pieces

| Piece | File | What it does |
|---|---|---|
| E-01 Taxonomy | `skills/family-shopping/scripts/reason-codes.mjs` | Stable `BSK-*` reason codes grouped approval/duplicate/quote/evidence/identity/input/host/onboarding, owner-facing message templates, mapping from core's existing reason/error strings. Additive only; codes never reused. |
| E-02 Trace | `skills/family-shopping/scripts/trace.mjs` | `basket.trace.v1` schema + validator (unknown/sensitive fields rejected), `createTracer({onTrace, now, runId, revision})`, redaction by construction, canonical-JSON sha256 hashing, opaque aliases. Default no-op. |
| E-02 Wiring | `skills/family-shopping/scripts/tools.mjs` | `run(name, args, {onTrace, now, runId})` emits run/quote/comparison/list/approval-requested/guardrail events. Results and thrown errors are identical with or without tracing; a throwing sink cannot change core behaviour. `now` is the injected clock (fixed ms or function); default is the real clock. |
| Household decisions | `skills/family-shopping/scripts/core.mjs` | [Audited approvals](adr/0002-exact-approval.md) emit optional grant, denial and revocation traces after journal acknowledgement. |
| E-03/E-04 Evals | `evals/datasets/{core,adversarial,frontier}.jsonl`, `evals/runner.mjs` | Versioned golden + adversarial cases, deterministic scorers (exact outcome/error, exact cents, reason code in trace, trace-type subsequence, `may_pay=false`, schema-valid traces), `eval-report.json`, blocking gate. |
| E-05 Timeline | `skills/family-shopping/scripts/timeline.mjs` | `planHash` (canonical sha256 of the exact cart approval binds to), `approvalTimeline(events)`, `formatTimelineText` plain-text permission slip. |
| E-06 Host-sim | `evals/host-sim.mjs` | Scripted host transcripts: card once, one question at a time, consent-before-save, forget scope, allergy never inferred, assumed qty marked, injection as data. **Simulated — never human TTFV.** |
| E-07 History | `evals/HISTORY.md` | One row per release; public numbers only from a tagged report. |
| E-08 Diary | `docs/debug-diary.md` | DD-001…003 from the security-review gaps; every entry linked to eval cases. |

## Trace events (`basket.trace.v1`)

Every event: `{schema, traceId, spanId, parentSpanId, seq, ts, revision,
actor, type, outcome, reasonCode?, durationMs?, may_pay:false}` plus bounded
detail fields (integer cents, hashes, aliases, counts). Types:
`run.started/completed/failed`, `list.merged`, `quote.evaluated`,
`comparison.decided`, `approval.requested/granted/denied/revoked/expired/
consumed`, `evidence.checked`, `identity.denied`, `guardrail.triggered`,
`journal.quarantined`.

Redaction by construction: events carry hashes + bounded enums + cent
amounts, never raw household text, names, addresses, tokens or receipt
content. Store/approver labels leave only as opaque aliases
(`aliasFor`). The emitter allowlists fields and drops sensitive keys; the
validator rejects unknown fields, so a trace cannot quietly grow a leak.
`may_pay:false` is asserted on every event — a trace claiming otherwise is
itself a guardrail breach. Basket core calls no model, so traces carry no
`gen_ai.*` fields; a host involving an LLM can map events to OpenTelemetry
itself. No OTel SDK dependency.

The host owns the sink: core never opens files or network. Default is
no-op (privacy by default); a host/CLI may opt into writing JSONL.

```js
import {run} from './skills/family-shopping/scripts/tools.mjs'
const events = []
const result = run('plan_my_shop', {policy, quotes}, {
  onTrace: event => events.push(event),
  now: Date.now(),          // or a fixed ms integer in evals
  runId: 'host-opaque-id',  // reused as traceId
})
```

## Approval timeline

`approvalTimeline(events)` produces the permission-slip story — requests
merged (duplicates flagged) → quotes evaluated (exclusions with reason
codes) → recommendation or withheld → approval requested (exact total +
plan hash) → granted/expired/consumed → evidence reconciled.
`formatTimelineText(events)` renders the copyable plain-text slip.
`planHash(cart)` answers "what exactly did I approve?" without storing
household text: any item/pack/qty/price/fee/total change changes the hash.

Honest limit, printed on every slip: host-held and hash-bound is **not**
tamper-proof and **not** a neutral receipt layer. Who holds the shared
record stays an open question, labelled as such.

## Eval tiers and gates

- **Core** (blocking): golden scenarios migrated from the synthetic pack —
  comparison, exclusions with reason codes, duplicates, 1-cent approval
  expiry. Must pass 100%.
- **Adversarial** (blocking): nested payment fields, shrinkflation,
  fee-only/equal-total changes, injection-as-data, duplicate summing,
  stale revision. Any approved/recommended outcome here is a severity-1
  guardrail breach. Must pass 100%, breaches must be 0.
- **Frontier** (tracked, non-blocking): known-hard gaps scored honestly —
  FRONT-01 and FRONT-02 also have mandatory regression tests for
  revision advancement and acknowledged approval tracing. Outstanding
  gaps include shrinkflation, vision accuracy and time to first value for a real user. Regressions need a debug-diary entry explaining accept-or-fix.
- **Host-sim** (blocking, simulated): onboarding host behaviour. Labelled
  simulated in every report; the human pilot replaces it with measured
  funnel fields.

Datasets are append-only JSONL; changing an expectation requires a notes
changelog line plus a version bump. Cases materialise deterministically
from the synthetic demo fixture at a fixed clock — no wall-clock flakiness,
no live data.

```sh
node evals/runner.mjs                            # summary, exit 1 if gate fails
node evals/runner.mjs --out evals/eval-report.json
npm run eval
node --test                                      # includes test/evals-observability.test.mjs
```

## Metrics that must stay zero

Payment attempts · silent substitutions · approvals carried across a change ·
duplicate quantities summed · household data in public demo traces ·
`may_pay=true` anywhere · allergy inferred · invented price/fee/pack in
onboarding extraction. Quality trends (pass rate by tier/tag, frontier
score, withheld rate by reason, approval friction) come from the report and
`evals/HISTORY.md` — synthetic spread is never quoted as "savings", and
simulated TTFV is never quoted as human TTFV.
