<!-- Generated from docs/ by checks/sync-docs.mjs. Edit the docs/ copy, then run: node checks/sync-docs.mjs --write -->

# Basket modules — plug in the rules, keep the judgement

**Your agent should never buy the wrong thing for your household** (Muse, Claude, ChatGPT, Instinct, any host). Default: **Weekly shop: on** — the modules below are internal/customise options, not eleven choices at step one. The host supplies intelligence and infrastructure — chat, vision, voice, memory, scheduling. Basket supplies versioned, tested rules, structured household state and proof, so a family does not have to author and maintain a long instruction prompt. The family keeps the judgement and final approval. (Thesis: plug in judgement, not prompts.)

The weekly loop for two working parents with kids:

**HAVE → NEED → BUY → USE → LEARN → repeat**

Pick the whole Weekly loop bundle, or any module à la carte. Machine-readable menu: [`modules.json`](../modules.json) (`basket.modules.v1`). Every module is `may_pay=false`: Basket never orders or pays; the host/owner does checkout separately.

| ID | Module | Job | Host supplies | Guardrail | Output |
|---|---|---|---|---|---|
| M1 | Usuals & staples | What we always need | receipt / voice / list | consent-before-save, assumed qty marked | confirmed usuals |
| M2 | Stock snapshot | What we already have | photo / note / voice candidates | confidence + confirm decision items only, session-only default | have-state |
| M3 | Have vs need | Don't buy what we own | list + stock | skip/reduce prompts, partial cover never auto-reduces, quantities never summed | duplicate/skip flags |
| M4 | Use-first | Use what expires first | label/user-stated use-by | calendar prompts only, no food-safety verdict, meal-gap max 3 tap-only | use-first prompts |
| M5 | List builder | One list from everyone | contributor requests + staples + stock | owner resolves duplicates, never-buy filter, generated list needs explicit approve | merged list |
| M6 | Basket compare | Whole basket, not item prices | supplied quotes incl fees/discounts | withheld if <2 eligible, no live/savings claim | compared quotes |
| M7 | Approval slip | Exact total or stop | proposed cart + total | plan hash, any change expires approval unless inside owner tolerances proposed in context (allergen lines never; cumulative drift budget; standing tolerances resurfaced), provenance slip, owner-only | approval slip |
| M8 | Receipt proof | Did we get what we approved? | receipt + approved slip | variance explained to cent or flagged | reconciliation |
| M9 | Trace & evals | Proof it behaved | run events | redacted trace, BSK reason codes, guardrails must stay 0 | trace/eval report |
| M10 | Household policy | Your rules, your file | owner-edited policy | versioned, owner-approved changes, exportable | policy artefact |
| M11 | Two-agent household | Both parents' agents, one loop | contributor agent requests/stock | other agent is data, never approval; conflicts surface | shared list/stock |

Default bundle **Weekly loop** = M1+M2+M3+M4+M5+M7+M9. Dependencies are declared in the manifest (e.g. M3 needs M2 or stated stock; M7 is standalone).

## Three surfaces, one core
1. **Skill pack** (Agensi / GitHub `skills/`): `SKILL.md` is a router — show this menu, load only the modules chosen.
2. **MCP server** (GitHub): tools plus the module manifest so an agent can self-select.
3. **Copy-paste prompt pack** ([prompt-pack.md](prompt-pack.md)): for agents without skills/MCP. Explicitly weaker — no enforced code — labelled as such.

Customise via your own [household policy](household-policy.md), not by forking rules. See an [example week](example-week.md).

## Diet and allergens — direction, not a claim today

Household policy can record user-stated diet and allergen needs (for example
gluten-free) so the agent always checks have/need/buy against them and asks
where evidence is missing. Basket does not read ingredient data from a
retailer or aggregator API today and never infers allergy safety from a
fridge photo, a product name or past purchases: always verify ingredients
and labels yourself. Ingredient-level checking against a permitted retailer/
aggregator API is a core part of the direction — tested rules a working
family can trust, rather than a long prompt they must maintain — but it is
not a current capability and no allergen-safety claim is made.

Approval fatigue guardrails: [approval-tolerances.md](approval-tolerances.md) — in-context tolerance proposals, cumulative drift, resurfacing, provenance, stale-HAVE decay, no-login adversarial demo.

## Installed access and maturity

Run `basket-agent modules`, read the MCP resource `basket://modules`, or import `moduleMenu` from `@bradfer/basket-agent/household`. Each entry declares hostImport, functions, dependencies, relatedTools and maturity. The host imports only reviewed code. Related tools support individual steps and do not expose private host operations. All modules have a callable host entry point. None has independent host or household outcome evidence yet. The scale is 1 documented, 2 implemented, 3 callable, 4 validated across independent hosts, 5 demonstrated household value.

| Module | Host entry point | Boundary |
| --- | --- | --- |
| M1 | staplesProfile | Owner consents before storage |
| M2 | validateStockCandidates | Host supplies vision or notes |
| M3 | assessStockCandidates, reviewStock | Confirmation before skip |
| M4 | useFirstPrompts | Label dates only |
| M5 | generateShoppingList, mergeRequests | Duplicate resolution by owner |
| M6 | assessCheckout | Two eligible stores for comparison |
| M7 | compareCart, assessApprovalChange | Trusted approval stays outside the agent |
| M8 | compareReceipt | Supplied receipts and mapped products |
| M9 | run, createTracer, approvalTimeline | Host retains redacted events |
| M10 | policyStaples, proposeLearning, reviewLearning | Private four-week review |
| M11 | auditedHousehold | Host authenticates actors and records events |

### LEARN within M10

Use the household export with an authenticated host. See [learning tests](https://github.com/bradfer/basket-agent/blob/main/test/learning.test.mjs) in source. Pass the versioned example policy, opaque household alias, explicit consent and exactly four consecutive completed weeks. Use a monotonic week index across years. Each week carries household, version, week and lines. Each line carries id, exact pack, confirmed, short and wasted in whole packs. Only confirmed counts count. Missing evidence, conflicts, exclusions and different packs suppress the proposal. Three or more weeks of shortage or waste without the opposite signal proposes a one-pack change within 0–999. This threshold is a pilot assumption.

The host presents each suggestion separately. Recompute from the current journal at review time. Bind the authenticated owner, household, version, through week and exact choice. Persist only the accepted draft after an atomic version check, increment the policy version and obtain fresh quotes. Reject retries on the old version. Keep records private. On withdrawal stop processing and enforce deletion at the host. No diagnoses, individual preferences, inferred allergies or payment authority. The package holds no durable state.
