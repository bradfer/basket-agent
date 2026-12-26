# Distribution checklist

1. Create a repository named basket-agent and put these files at the root. Keep the Apache licence. Review ownership and any third-party contributions before making it public.
2. Suggested GitHub description — Plug in judgement, not prompts: modular HAVE→NEED→BUY→USE→LEARN guardrails for a personal agent running a working family's weekly food loop. MCP and Agent Skills, may_pay=false.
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
