> Tier: Experiment (see ARCHITECTURE.md). Review by 31 Jan 2027: promote with tests or archive. Synthetic only, may_pay=false.

# Household memory decision record · 28 December 2026

Run `node experiments/memory/run.mjs` from the repository root on Node 22+.
Only synthetic data generated in-process. No user input, network, order, payment,
published package change or real host integration. Temporary files are removed on exit.
Use the existing core staples profile, candidate assessment and decay functions.

## P0 contract for review

Keep memory below M1–M11. A host adapter must advertise session-only, local,
host-held or synced mode and its actual export, deletion and access limits.
Default to session-only. Enable local persistence per owner grant. Any adapter
unable to demonstrate the guarantees must stay session-only for that scope.
Separate portable observations from decision evidence and local authority.

| Scope | Data and provenance | Lifetime and action |
| --- | --- | --- |
| Profile | Owner-confirmed staples, packs and exclusions | Reconfirm on changes. Conflicting restrictions block affected decisions. No inferred preferences. |
| Stock | Observations with source reference, observed time, recorded time, quantity basis and pack | Latest snapshot only in lab. Preserve original clock. Fridge 4h, pantry/freezer 7d, lower confidence at half-window. Stale or disputed evidence can only ask. |
| History | D only, dated review choice and reported surplus or need | Eight weeks in lab. Only last two outcomes per item inform a check. No automatic change to quantities. |
| Authority | Grants, identity, roles, tolerances and approvals | Outside portable data. Require a trusted destination and fresh local authorisation. No imported approval or payment. |

Lab envelope `basket.pack.lab.1` carries household, may_pay=false and scoped records
with actor, recorded time (at in epoch ms), local deletion generation and value.
The fixture validator is executable in run.mjs. It accepts a fixed synthetic profile.
It is not a public interchange standard. No image, credentials, address, child data,
medical inference, receipt payloads or real spend. Expire observations independently
from erasing them. Never silently merge duplicate quantities or owner decisions.

Before real use, require authenticated context independent of file contents,
explicit revocable scope receipts, versioned migrations, encrypted storage and
atomic writes. Define minimal retention and prove deletion across views, history
and backups. Lab forget removes local stock, retaining profile, and rejects a
pre-forget snapshot while the external generation is available in memory.
It cannot revoke detached exports or survive loss of that floor. Disconnected
copies, restart-safe deletion, key recovery, multi-writer sync and real host
identity remain open. No production persistence is enabled.

## Experiment and preselected targets

100 paired households, 8 weeks, 5 eligible items, 4 arms per scenario.
Seed 20261228. Each item has a stable per-household probability of surplus
uniformly drawn from 10–80%. The state can flip after observation with
probability age in hours / 600. Notes cover a fraction of positive observations
after week one, aged 1–180 hours. Same world in every arm. Weekly snapshots
are independent conditional on item rates, with no purchase feedback.
B–D remember the same fixed profile. C and D get previous-session stock.
D asks about items with surplus on both previous occasions when no note exists.

A asks for usuals and exclusions every week. Count those two prompts after week
one as repeats. Count every stock or history review separately, including stale
checks. A duplicate proposal means a retained buy line when stock already covers
it, before any checkout. Answers are perfect and all outcomes are supplied free.
No cost assigned to notes, consent, corrections or collecting outcomes.
This favours memory. Zero erroneous skips is conditional on correct responses.

| Main scenario · 50% coverage | Repeats | All questions | Week 1 → 8 per household | Duplicate proposals |
| --- | ---: | ---: | ---: | ---: |
| A session | 1400 | 1600 | 2 → 2 | 1873 |
| B profile | 0 | 200 | 2 → 0 | 1873 |
| C profile + stock | 0 | 1019 | 2 → 1.06 | 1156 |
| D plus outcomes | 0 | 1511 | 2 → 1.89 | 945 |

All persistent arms clear 40% fewer repeated profile questions by construction.
C and D clear 30% fewer duplicates at 50% coverage. C reduces all questions
36.3%, D only 5.6%. Each persistent arm round-tripped 100/100 synthetic packs
at week five between two temporary files on one runtime. Negative assertions
exercise revoked local stock restore, mismatched household, missing permission,
injected approvals, contributor writes, stale/conflicting stock and missing answers.
This is fixture validation, not independent host, security or deletion assurance.

| Note coverage | C duplicates | D duplicates | Extra checks D | Extra hits D | Expected hits if checks chosen uniformly within same shop |
| --- | ---: | ---: | ---: | ---: | ---: |
| 10% | 1743 | 1358 | 691 | 385 | 335.15 |
| 50% | 1156 | 945 | 492 | 211 | 188.15 |
| 90% | 646 | 560 | 348 | 86 | 78.10 |

At 10% neither meets the duplicate target. At 90% C already asks 1612
questions against A's 1600. At 50%, history beats equal-budget uniform checking
by about 23 hits across 800 shops. This comparison isolates item selection
conditional on the same weekly budget, not the choice of when to ask.

## Next decision

Prioritise opt-in profile plus stock. Test grouped review and the cost of note
capture before adding history. Compare two recent outcomes with no history
under a fixed question budget. Verify actual host capabilities using the same
pinned artifact in two independent agents. Record unavailable capabilities as
unknown. Keep distribution measurements separate. Human repeat use, time
saved and realised savings remain unmeasured.
