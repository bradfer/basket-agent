# Basket architecture map

One page: what is canonical, what is experiment, what is research.
If two surfaces disagree, the higher tier wins and the lower is a bug.
Full handover, expected outcomes and graduation criteria:
[docs/handover-core-vs-experiments.md](docs/handover-core-vs-experiments.md)

Outcome: Basket helps families delegate the weekly shop to an AI
agent without giving up control — less mental load, fewer duplicates
and wasted trips, important decisions stay with you.

## Product (canonical, shipped in the npm package)

- `skills/family-shopping/scripts/` — the rules engine. Zero runtime
  dependencies, Node >= 22, money as integer cents.
  - `core.mjs` planning/compare/merge; `approval.mjs` exact-total
    assessment; `tolerance-proposals.mjs` standing-tolerance proposals
    (split out 29 Dec 2026, behaviour unchanged); `stock*.mjs`,
    `staples.mjs`, `learning.mjs`, `trace.mjs`, `timeline.mjs`,
    `reason-codes.mjs`, `time.mjs` (new code imports time helpers here).
  - Public entries are the `exports` map in `package.json`, each with a
    sibling `.d.ts`. Error codes are a stable contract: `docs/errors.md`.
- `skills/family-shopping/SKILL.md` + `references/` — instruction-guided
  mode. The five shared references are generated from `docs/` by
  `checks/sync-docs.mjs`; edit `docs/`, never the copies.
- `bin/` CLI and the four read-only MCP tools (`tools.mjs`).
- Manifests, one job each: `modules.json` = module menu;
  `capabilities.json` = MCP tool list; `capability-card.json` =
  generated public card (from `checks/capability-card.mjs`);
  `checks/proof.json` = generated proof counts
  (`checks/update-proof.mjs`, never hand-typed).
- Maturity, honestly: implemented, callable, tested on synthetic data.
  Not yet validated across independent hosts or demonstrated
  household value. That evidence gap is the next product work.

Core non-negotiables: never orders or pays; no live prices/stock;
no allergen-safety claim; silence never authorises; unknown stays
unknown; consent before save; authority never imports.

## Experiment (excluded from package, review-dated, synthetic only)

Each experiment answers one question. Graduation into Product needs
all of: real-household or independent-host evidence for its stated
outcome (who carried the work counted), core entry point with types/
errors/tests/docs/card, consent/privacy/security review for any
persistence, and Bradley's explicit promote decision at review date
— promote, extend once with reason, or archive. No accumulation.

- `experiments/first-run/` — 60-second first run + holds. Outcome:
  value without login, protected choices honoured, missed staples not
  increased. Review: 31 Jan 2027.
- `experiments/memory-next/` — household memory + ledger/meta-weights.
  Outcome: profile-only default, opportunistic grouped stock, no
  deliberate per-item capture, no transfer of labour. Two-host
  transfer still unproven. Review: 31 Jan 2027.
- `experiments/memory/` — earlier synthetic memory study. Review:
  31 Jan 2027; archive if memory-next supersedes it.
- Failure/unsuccessful-outcomes simulation — outcome: one grouped
  exception when a shop goes wrong, correction without carrying
  labour, no live retailer/refund claim until pilot evidence.
- `experiments/platform-sim/` — Basket beside powerful grocer
  platforms. Outcome: right order, right questions, proof of what
  happened, without Basket becoming catalogue/checkout/payment.
  ACP/UCP/AP2-shaped fictional fixtures only. Review: 28 Feb 2027.
- Discovery DISC-03–05 — not built; holds proven first, permitted
  data only. Validation PR #22 — rebase/rerun or close, do not rot.

## Research (not product, no claims)

- `research/wallet.mjs`, `distribution.mjs`, `evals/` datasets and
  scorers, `docs/distribution.md`, `docs/grocer-combinations.md`.
  Findings inform decisions; nothing here is a shipped capability.
  Discovery is not activation; unverified retailer combination means
  no capability claim; rights unknown means no.

## Decisions

Architecture decision records live in `docs/adr/`. Start there for why.
