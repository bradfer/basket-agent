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
