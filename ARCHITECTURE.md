# Basket architecture map

One page: what is canonical, what is experiment, what is research.
If two surfaces disagree, the higher tier wins and the lower is a bug.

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

## Experiment (on main, excluded from the package, review-dated)

- `experiments/first-run/` — 60-second first run + holds. Review: 31 Jan 2027.
- `experiments/memory-next/` — memory ledger/meta-weights. Review: 31 Jan 2027.
- `experiments/memory/` — earlier synthetic memory study. Review: 31 Jan 2027;
  archive if memory-next supersedes it.
Experiments are synthetic-only, `may_pay=false`, and must be promoted
into Product with tests or archived at review — not accumulated.

## Research (not product, no claims)

- `research/wallet.mjs`, `distribution.mjs`, `evals/` datasets and
  scorers, `docs/distribution.md`, `docs/grocer-combinations.md`.
  Findings inform decisions; nothing here is a shipped capability.

## Decisions

Architecture decision records live in `docs/adr/`. Start there for why.
