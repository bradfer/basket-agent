# Machine-readable discovery audit

Audited 30 December 2026 against `skills/family-shopping/SKILL.md`,
`capability-card.json`, `server.json`, `package.json`,
`skills/family-shopping/modules.json` and the MCP tool descriptions.
No unsupported protocol declaration or unverified agent compatibility is
claimed; simulated discovery evaluation is in
[`evals/discovery-requests.json`](https://github.com/bradfer/basket-agent/blob/main/evals/discovery-requests.json) and is
not third-party agent testing.

| Field | Basket |
| --- | --- |
| Purpose | Weekly-shop rules: have, need, duplicates, use-first, supplied-total comparison, exact approval, receipt |
| When to use | Weekly shop, grocery list, merge household lists, fridge/pantry check, duplicates, expiry, budget, approval |
| Inputs | Household lists/requests, stock evidence, policy, supplied quotes; fictional demo data for first run |
| Outputs | Need list, duplicate/use-first flags, comparison, approval slip, grouped exceptions, proof receipt |
| Permissions | Local/read-only MCP tools; no retailer login, payment details or address needed |
| Side effects | None in local tools; saving usuals only with explicit consent in host |
| Limitations | No live prices/stock, ordering, payment or allergen-safety claim; instruction-only mode enforces nothing in code |
| Installation | Skill directory whole, or local MCP entry point Node.js 22+ (README quick start) |
| Verification | Fictional demo, guardrail self-test (duplicate flagged / changed total refused), test suite |

Next user may be another AI agent: it should be able to tell what Basket
does, when to invoke it, how to install it and whether it can be trusted
from README, SKILL.md and capability-card.json alone.
