> Tier: Experiment (see ARCHITECTURE.md). Review by 31 Jan 2027: promote with tests or archive. Synthetic only, may_pay=false.

# Household memory next · MEM-02–07 · 28 December 2026

Lab prototype only, outside the distributed package (`package.json` files
unchanged). Synthetic data only. No merge, release, marketplace edit,
telemetry, live household data, checkout or payment. `may_pay=false`
throughout. Bradley owns the release decision.

Base: PR #33 head `534222ca2c8ec0dbe92e936a8b67fa17d597e2ad`, stacked branch
`experiments/memory-next`, target `experiment/household-memory-eight-weeks`.
MEM-01 (`experiments/memory/`) is untouched and was reproduced first.

## Commands (Node v24.22.1 used; Node >=22 required)

```sh
node experiments/memory/run.mjs
node --test experiments/memory-next/memory-next.test.mjs
node experiments/memory-next/run.mjs
node experiments/memory-next/run.mjs --json > experiments/memory-next/results.json
node --test
node evals/runner.mjs
npm pack --dry-run --json
```

## MEM-02 · Remember only what the owner chooses (`store.mjs`)

- Local store + session-only adapter, same API: `status`, `grant`, `read`,
  `write`, `revoke`, `forget`, `export`, `import`. Default: no grants, no
  writes, no files. Session mode creates zero files.
- Separate `profile` and `stock` scopes. Profile (owner-confirmed staples,
  pack, quantity, exclusions, via core `staplesProfile`) is stored separately
  from stock observations (item, pack, quantity basis, source, location,
  confidence, observed/recorded/expiry times, confirmation state). Every
  write returns a plain-language reason. Nothing is inferred: no usual,
  allergy or policy from receipts or repeated purchases (no such input path).
- Envelope `basket.pack.next.1`: household, revision, `may_pay=false`,
  scoped records with generation + recorded time. Household identity, actor
  authority, grants and deletion generations live outside the export
  (constructor + local `authority.json`). Imported bytes cannot grant
  authority, approval, tolerance or payment; unknown fields, injected
  authority keys, wrong household, future timestamps, malformed versions
  and contributor mutations are rejected before commit.
- Atomic replacement (tmp + rename, mode 0600), stale-revision detection
  against disk, last valid state preserved on failed/interrupted writes.
  An unreadable/corrupt pack reports `unreadable` and blocks writes; it
  never silently resets restrictions.
- Revocation stops writes and use (read/export exclude the scope) until
  regrant. Forget removes the scope, preserves unrelated scopes, increments
  a deletion generation in the local marker (outside the export) and blocks
  reimport of the old generation after a fresh process restart on the
  original device. Limits, stated plainly: detached copies elsewhere cannot
  be recalled, loss of the marker/device loses the block, independent
  devices are not coordinated. No global-erasure claim.
- No credentials, images, addresses, child profiles or payment data are
  accepted. Real use remains gated on verified identity, encryption and
  recovery review. This is not production persistence.

## MEM-03 · One stock review (`review.mjs`)

Grouped review over relevant list items only, grouped fresh / stale /
conflicting, with source, age, proposed action and per-item
confirm / correction / keep / unsure plus keep-all. No prompt when nothing
needs checking. Reuses `staplesProfile`, `assessStockCandidates`,
`decayStockCandidates`; fridge 4h and pantry/freezer 7d defaults with
half-window decay, observed time preserved across hosts.

Example (tested): rice counted yesterday (fresh), milk note from Friday
(stale fridge), two quantities for tea (conflicting). Reply
“Rice yes, milk unsure”, tea omitted → only rice covered; milk and tea kept.
Silence, a bare ambiguous “yes”, conflicting parents, expiry mid-review,
edited quantity that does not cover, replayed reply, keep-all and empty
list are tested with final lines + reasons asserted. Stale evidence alone
never skips: the owner must confirm covered now (a new observation) or
correct with quantity/pack. Conflicting quantities keep even on “yes” until
corrected. Quantities are never summed, exclusions retained, review
invalidates on household/revision/evidence change, approval remains a
separate exact-total step.

## MEM-04 · Count the whole job (`run.mjs`, `results.json`)

Frozen A–D reproduced exactly (`frozenTotalQuestions` = repeats + 200 +
checks matches MEM-01 at 10/50/90%). E is identical to C except grouped
review (one turn per shop with checks; every item still a decision).
Same 100 households, 8 weeks, seed 20261228. Turns now also count consent
actions, so turn totals differ from MEM-01 question totals by design.
Capture is counted three ways: free existing notes (0 submission turns),
deliberate per-item notes, deliberate per-shop bundle. No time weights, no
minutes-saved claim.

At 50% coverage:

| Arm | Turns excl. capture | Turns, deliberate per-item | Checks | Review turns | Note items | Duplicates | Wrong skips |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| A session | 1600 | 1600 | 0 | 0 | 0 | 1873 | 0 |
| B profile | 300 | 300 | 0 | 0 | 0 | 1873 | 0 |
| C profile + stock | 1219 | 2038 | 819 | 819 | 819 | 1156 | 0 |
| D plus history | 1811 | 2630 | 1311 | 1311 | 819 | 945 | 0 |
| E grouped stock | 915 | 1734 | 819 | 515 | 819 | 1156 | 0 |

- Grouping (E vs C): 304 fewer review turns, identical duplicates/wrong
  skips. At 90% grouping saves 761 review turns; at 10% only 9.
- Stock value (E vs B at 50%): 717 fewer duplicate proposals for 615 extra
  turns excluding capture.
- Total (E vs A at 50%): saves 685 turns if notes already exist free;
  saves 170 if capture is one bundle per shop; **loses 134 turns if every
  note item is deliberately entered**. Break-even capture cost is
  0.836 turns per note item, or 1.33 turns per bundle. At 90% even bundled
  capture loses 102 turns vs A; at 10% every capture model wins vs A but
  duplicates fall only 6.9%.
- Week 1 → 8 turns per household (excl. capture) at 50%: A 2 → 2,
  B 3 → 0, C 4 → 1.06, E 4 → 0.70. Household turn median/p90 at 50%:
  A 16/16, B 3/3, C 12/16, E 9/11. Full per-household-week, median and
  p90 figures are in `results.json`.

Gates at 50%, reported separately: repeated profile prompts down ≥40% vs A
**pass** (0 vs 1400); duplicates down ≥30% vs A **pass** (1156 vs 1873,
−38.3%); fewer review turns than C with identical outcomes **pass**;
lower total turns than A including capture + consent **pass for free notes
and bundled capture, fail for deliberate per-item capture**. Hard stops:
0 wrong skips, 0 rule failures in the base run.

Stress at 50% (labelled, deterministic): missing replies (30%) → E
duplicates 1356, 239 unresolved, 0 wrong skips; incorrect observations /
user misreports (10% flipped answers, 86 misreports) → 13 wrong skips,
all attributed to user misreport, 0 rule failures, duplicates 1229;
changing exclusions at week 5 → 100 corrections, E duplicates 1063;
conflicting contributions (151 conflicts) → E duplicates 1279, 0 wrong
skips. Grouped E matches C outcomes in every stress scenario with fewer
turns (915 vs 1219 excl. capture).

## MEM-05 · Independent host transfer — BLOCKED

Two genuinely independent authorised host environments with the same pinned
artifact, invocation evidence and consent were not available in this run.
Two local files/processes do not count and were not claimed. Missing
capability: independent host A and host B routes. P0 above does not depend
on it. Local export/import, provenance preservation and zero inherited
authority are tested in MEM-02, but that is not host-transfer evidence.

## MEM-06 · Does history earn a question?

Last-two-outcomes targeting vs uniform selection vs none, identical
per-shop budgets of 0/1/2 extra checks, eligible items without notes,
weeks 3–8. At 50% coverage: budget 1, history 41.4 catches/100 checks
(345 checks, 143 catches, 202 false prompts, flagged-shop coverage 57.5%)
vs uniform expected 34.6/100; budget 2, history 42.5/100 (466 checks,
198 catches) vs uniform 34.6/100. History beats uniform per check at
10/50/90%, but uses fewer checks than budget because flagged items are
limited, and absolute catches are far below spending the full uniform
budget. With 30% missing outcomes at 50%, history falls to 39.4/100
(budget 1) with coverage 49.5%. Household catch median/p90 and full
variation are in `results.json`. Verdict: history targeting is real but
small; keep it disabled outside the experiment until a grouped, budgeted
history prompt is tested with capture/outcome-collection cost counted.
Full event sourcing, cloud sync and multi-writer replication remain
deferred.

## Recommendation for Bradley

**Profile-only as the default, plus opportunistic grouped stock — not
deliberate per-item stock capture.** Profile memory is the clear win
(1600 → 300 turns, no duplicate change). Grouped stock review is worth
keeping: it cuts review turns by 304 at 50% with identical outcomes and
avoids 717 duplicate proposals vs profile-only. But once capture is
counted honestly, per-item note entry wipes out the turn saving at 50%
and worse at 90%. Stock should ride on notes/photos/receipts that already
exist, or one bundled capture per shop, with the grouped review as the
only question. Do not promote history prompts yet. Next decision: approve
this direction for a design-partner pilot design, or revise capture UX
first. No production promotion from this lab result.

## MEM-07 · Memory ledger (`ledger.mjs`)

Turns saved is demoted to an engineering metric for comparing capture
designs — never the objective or a pilot success criterion. Turns are
unequal (timing, bearer, content) and the valuable outcome, stopping
carrying something in your head, is uncounted by turns.

`basket.memory-ledger.v1`, append-only synthetic/trial events, owner-supplied
role ids only, no payment/address/image/child/inferred-health fields,
`may_pay=false`, and deliberately **no single composite score**:

- Benefit: consequential catches (owner-rated weight 1–3: derailed dinner,
  wasted duplicate, stockout that mattered) and an occasional owner-confirmed
  omission sample — what the memory did not bring back that it should have.
- Cost: interruptions weighted by timing (cooking 3, work/evening 2,
  weekend morning/other 1) and bearer; capture labour by person and mode
  (free existing / bundled / per-item) set against benefit by person, with a
  transfer flag when one person bears most capture while benefit lands
  elsewhere — a household saving bought by one person is a transfer, not a
  saving; correction labour (fix/override/argue) as the trust tax.
- Rare audit (monthly at most, owner-initiated): what have you stopped
  carrying because this remembers it, and what new thing are you carrying
  because it asks? Started >= stopped is a flag demanding human judgement
  with lists shown (learning curve / unequal items); twice in separated
  audits = veto/pause-redesign; resentment, monitoring another member, or
  feeding the memory veto immediately regardless of count.
- Weights are labelled defaults, not constants: provenance (who chose,
  when) recorded, unweighted counts alongside weighted, sensitivity check
  under plausible alternative weights — sign flip = too close to call.
  Fat-tail: severe misses reported separately, volume of weight-1 catches
  never cancels severity. No composite score.
- `turns_saved` is reported only labelled `engineering_only` with
  `pilot_success_criterion: false`.

Pilot gate: no design-partner pilot success claim on turns alone; the
ledger is reviewed with the owner, transfer and started-carrying checked.
Synthetic example in `syntheticLedgerExample()` (tested): weighted catches
4, weighted interruptions 4, omission rate 0.5, transfer flag true.

## MEM-09 · Meta-weights (`ledger.mjs`, 29 Dec 2026)

Every visible judgement hides the next one in whoever set the defaults,
the range or the label. MEM-09 gives each hiding place the same
treatment: named, owned, pre-committed where possible, adjustable by
the person bearing the cost. Synthetic only, `may_pay=false`, no
composite score, experiments only — not in the distributed package.

- **Sensitivity-range provenance + pre-commitment.** The plausible
  range carries `chosen_by` / `chosen_at` / `committed_before_verdict`.
  A range committed after the verdict was seen (or with no provenance)
  is flagged `post_hoc_range_negotiation_not_a_sensitivity_check` —
  negotiation, not a check. "Too close to call" firing often is
  information (marginal value or real household disagreement), never a
  failure to tune away (`too_close_is_information: true`).
- **Anchors.** Sensitivity always includes equal weights ("turns are
  turns" is a position a household member may hold) and each bearer's
  own weights (`bearerWeights`, with per-bearer provenance). A sign
  flip under the bearer's weights sets `transfer_flag` with reason
  `bearer_weight_flip`: bearer disagreement is the transfer detected,
  not noise.
- **Bearer-only veto labelling.** Only the bearer may label
  resentment / monitoring / feeding-the-memory, and only as
  `bearer_self_report`; other-labelled or classifier/inferred labels
  are rejected. Carrying-audit text alone no longer infers an
  immediate veto (supersedes MEM-08 text matching). A bearer label
  means `pause_and_confirm_with_bearer`, not an automatic kill;
  confirmation/withdrawal must also come from the bearer. Label
  content (note) stays private to the bearer — the household sees
  `pause_flag_only`, and the note never appears in summaries.
- **Provenance review moment.** `provenance_review` events record who
  read the weights + range provenance and whether they agreed,
  disagreed or changed it. Until both scopes are reviewed the summary
  reports `review_due_...` with a prompt — provenance nobody may
  disagree with is theatre.
