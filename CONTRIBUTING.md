# Contributing to Basket

Basket helps families delegate the weekly shop to an AI agent without
giving up control. It is a personal project; contributions should keep
that promise sharper, not bigger.

## Ground rules

- Synthetic data only. No real household, payment, address or health data.
- `may_pay=false` always. No payment path, no live retailer prices.
- Zero runtime dependencies. Dev-only tooling (Prettier) is fine.
- Outcome first: external copy describes impact in plain English, not
  internal flags or test counts.

## Run things

```sh
node --test                 # full suite
node evals/runner.mjs       # eval gate
node checks/lint.mjs        # syntax + whitespace lint
npx prettier --write "**/*.mjs"   # format (dev-only)
node checks/sync-docs.mjs --write # regenerate skill reference docs from docs/
node checks/update-proof.mjs --write # regenerate proof counts after suite changes
sh checks/verify.sh         # packed-install end-to-end
```

## Before a PR

Tests green, formatted, docs edited in `docs/` (not generated copies),
proof regenerated if the suite changed, and a CHANGELOG entry under
Unreleased. Decisions that change behaviour get an ADR in `docs/adr/`.
