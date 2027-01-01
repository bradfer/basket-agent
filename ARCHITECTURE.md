# Basket architecture map

[Documentation](docs/README.md) · [Decision records](docs/adr/README.md) · [Experiment register](docs/handover-core-vs-experiments.md)

Basket separates household decisions from the host that presents them.
The host authenticates people and supplies observations, quotes and
storage. The rules engine checks the supplied context. A person reviews
the result. Purchases happen outside Basket.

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

## Experiments

The package excludes `experiments/`. The [experiment register](docs/handover-core-vs-experiments.md)
owns the inventory, evidence requirements and review dates. A simulation
cannot add an operation to the public interface.

## Research (not product, no claims)

- `research/wallet.mjs`, `distribution.mjs`, `evals/` datasets and
  scorers, `docs/distribution.md`, `docs/grocer-combinations.md`.
  Findings inform decisions; nothing here is a shipped capability.
  Discovery is not activation; unverified retailer combination means
  no capability claim; rights unknown means no.

## Decisions

Architecture decision records live in `docs/adr/`. Start there for why.
