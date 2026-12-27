# Distribution checklist

1. Create a repository named basket-agent and put these files at the root. Keep the Apache licence. Review ownership and any third-party contributions before making it public.
2. Language stack (use each line for its job; never lead onboarding/catalogues with the thesis):
   - Product headline: Add tested weekly-shop rules to the agent you already use.
   - Plain explanation: Basket checks your fridge and pantry, flags duplicates and food to use first, compares supplied totals and stops for your exact approval. It cannot see live supermarket prices, order or pay.
   - Primary action: Add Basket. Secondary: Try the fictional shop.
   - Trust line: Plug in the rules. Keep the judgement.
   - Brand thesis only: Plug in judgement, not prompts.
   - Catalogue/skill description: intent-led (weekly grocery shop, two lists, fridge/pantry, duplicates, expiry, supplied totals, exact approval), with near-miss boundaries.
   Suggested GitHub description — Add tested weekly-shop rules to the agent you already use: HAVE→NEED→BUY→USE→LEARN, plug in the rules, keep the judgement. MCP and Agent Skills, may_pay=false.
   Agensi: baseline freeze — capture current best_for line/rank/delivered payload before any copy/file edit; do not submit v1.5 until that baseline exists (one surface change at a time).
3. Suggested topics — mcp-server, agent-skills, personal-agent, family-shopping, household, agentic-commerce, multi-agent, human-in-the-loop, approval, guardrails.
4. Run node --test on a clean clone. Tag a reviewed release v0.1.0. Give clients the fixed release or commit and the skills/family-shopping directory. Verify the actual repository URL and release checksum before distributing.
5. For broader MCP discovery, choose a supported package distribution or a real authenticated remote endpoint. Register only after verifying the publisher namespace and completing the current registry requirements. This source archive is not a registry entry. Verify ownership of the npm scope before publishing.
6. Test discovery from a clean client with no prior Basket context. Record separately whether it found the repository unaided, installed the skill, discovered four tools, reproduced the fictional totals and handled a changed cart correctly. A successful direct link tests interoperability only.

Primary references

- [Agent Skills specification](https://agentskills.io/specification)
- [MCP transports](https://modelcontextprotocol.io/specification/2025-11-25/basic/transports)
- [MCP Registry publishing guide](https://modelcontextprotocol.io/registry/quickstart)

## Trust pack — publish only what the card says

[capability-card.json](capability-card.json) is the canonical machine-readable
card (schema `basket.capability-card.v1`): job, triggers/non-triggers, modes
(instruction-guided skill vs 4 MCP tools vs 11 host modules), prerequisites,
permissions, data handling, aliases (`basket-agent` / `family-shopping` /
`@bradfer/basket-agent` / `io.github.bradfer/basket-agent`), install routes,
proof and limits. It is generated from `package.json`, `server.json`,
`SKILL.md`, `modules.json` and `capabilities.json`; regenerate with
`node checks/capability-card.mjs --write` and never hand-edit it — the
consistency tests fail on drift. Catalogue copy on any surface must not claim
more than the card.

- **Pinned version:** 0.4.0 · **Licence:** Apache-2.0 · **Runtime:** Node.js 22+, no runtime dependencies, no account or API keys.
- **Permissions:** `may_pay=false` everywhere; four read-only MCP tools, no required scopes, no side effects.
- **Data policy:** supplied inputs only, consent before saving, no card/loyalty/address storage, no network calls or analytics in the local package.
- **Proof (2026-12-27):** tests 274/274 (`node --test`); evals core 27/27, adversarial 18/18, host-sim 18/18 simulated, frontier 3/8 tracked, guardrail breaches 0. Clean-environment install evidence: [docs/install-verification.md](docs/install-verification.md) (skills CLI audited and pinned, telemetry disabled; MCP stdio smoke; time to first fictional result).
- **Limits:** no live prices/stock, ordering or payment; supplied-quote compare only; allergen checking is future direction with no claim today; instruction-guided mode is not code-enforced. npm publication remains unverified — the identifier is manifest-only until a release passes clean public retrieval.

## Release commands

The default targets are bradfer/basket-agent on GitHub and @bradfer/basket-agent on npm. Verify both identities first. If you change the scope, update package.json and server.json together.

```sh
node --test
npm publish --dry-run --access public
npm whoami
npm publish --access public
mcp-publisher login github
mcp-publisher publish
```

For an authenticated GitHub CLI with push access, run the following manual measurement after publication. GitHub traffic has a rolling 14-day window. Keep snapshots private and avoid double-counting overlapping dates. Package downloads include automation and are not usage counts.

```sh
node distribution.mjs
```
