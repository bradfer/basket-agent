# Household intelligence · 27 December 2026

> Historical snapshot. The candidate, rollback references and open issues below describe December 2026. For current work use the [documentation index](README.md), [installation pin](../README.md) and [audit protocol](https://github.com/bradfer/basket-agent/blob/main/AUDIT.md).

Decision record for maintainers. The design ambition is portable, tested judgement across commerce. Current scope is the household food cycle for two working parents. The host provides the interface, identity, vision, storage and scheduling. The family controls choices. No payment authority or automatic shopping.

| Work | Where to verify | Remaining evidence |
| --- | --- | --- |
| P0 distribution | 0.4.0 candidate c54763ddc28ef191fd8f8c485b0dc3b9fc0520ae · checks/public-install.mjs · test/release.test.mjs | Require the public-download push job on the pin commit as well as both Node PR jobs. Check main after merging. |
| P0 module access | [11 modules](modules.md), CLI, MCP resource, checks/modules.mjs | Two independent hosts still need to complete the journeys. |
| P1 comparison | [Blind packets and scorer](agent-trials.md) · 25 synthetic families × 4 weeks | Run actual agents across all three arms. No model advantage established. |
| P1 discovery | [Fixed-query evidence](discovery-snapshot.json), EVALUATION.md | Verify independent selection and authenticated Agensi retrieval. |
| P1 learning | M10 in [the host guide](modules.md), test/learning.test.mjs | Measure repeated use, rejected proposals, actual shortages and waste. |

The immutable candidate precedes this documentation commit. Follow the reviewed current README for installation. Do not follow an older archive's own installation instructions. Give reviewers the exact candidate SHA. Do not infer npm or registry publication. Keep fixture data fictional. No live provider or household validation is implied.

Run `sh checks/verify.sh`, `node evals/runner.mjs` and `node evals/weekly.mjs`. Investigate every failing gate. The exploratory frontier includes known gaps in revision handling, tracing, product evidence, timing and vision. A green blocking suite does not close them. If rollback is needed, restore the previously verified integrated archive 15fb05e3e0a996352a2c3b633406bc2e592de066 and its matching README and checks from 2b83e11 together. Never mix versions. Preserve the four read-only tools and keep payment disabled.
