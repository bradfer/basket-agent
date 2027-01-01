## What changed and why (outcome first)

## Checklist
- [ ] `node --test` green; evals green
- [ ] Formatted (Prettier), lint clean
- [ ] Canonical guide updated, new guides linked from `docs/README.md`, generated copies synced and `npm run docs:check` green
- [ ] Proof regenerated if suite changed (`node checks/update-proof.mjs --write`)
- [ ] Synthetic data only; `may_pay=false` intact
- [ ] CHANGELOG Unreleased entry; ADR if behaviour/decision changed
