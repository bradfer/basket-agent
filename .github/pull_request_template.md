## What changed and why (outcome first)

## Checklist
- [ ] `node --test` green; evals green
- [ ] Formatted (Prettier), lint clean
- [ ] Docs edited in `docs/`; `node checks/sync-docs.mjs --write` run if shared docs changed
- [ ] Proof regenerated if suite changed (`node checks/update-proof.mjs --write`)
- [ ] Synthetic data only; `may_pay=false` intact
- [ ] CHANGELOG Unreleased entry; ADR if behaviour/decision changed
