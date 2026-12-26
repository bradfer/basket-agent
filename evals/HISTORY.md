# Eval history

One row per release (not per commit), so the trend is visible in-repo without
noise. Numbers may only be quoted publicly (Agensi listing, Substack) from a
tagged report — never rounded up, never from an untagged local run.
Frontier score is published alongside the blocking tiers: honesty is the
differentiator. Simulated host results are never human time-to-first-value.

| Date | Release / dataset | Core | Adversarial | Host-sim (simulated) | Frontier (tracked) | Guardrail breaches |
|---|---|---|---|---|---|---|
| 2026-12-26 | dataset 2026-12-26.1 (local, pre-release) | 18/18 | 12/12 | 10/10 | 2/6 | 0 |
| 2026-12-26 | dataset 2026-12-26.2 fridge/stock F-01..F-07 (local, pre-release) | 22/22 | 16/16 | 15/15 | 3/8 | 0 |

Reproduce: `node evals/runner.mjs --out evals/eval-report.json`
(report is a CI artefact, git-ignored; this table is the durable record).
| 2026-12-26 | dataset 2026-12-26.3 stock test gaps G-01..G-06 (local, pre-release) | 27/27 | 18/18 | 18/18 | 3/8 | 0 |
