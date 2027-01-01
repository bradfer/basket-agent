# Basket — catch the household shopping mistake before you approve it

[![Basket tests](https://github.com/bradfer/basket-agent/actions/workflows/test.yml/badge.svg)](https://github.com/bradfer/basket-agent/actions/workflows/test.yml)

## Your agent should never buy the wrong thing for your household.

Basket is an open-source skill and collection of MCP tools for personal AI agents. It exists to prevent one expensive, embarrassing or exhausting mistake: buying what your household cannot use, already has, or never approved.

It matters most where “wrong” genuinely hurts: a child or adult with an allergy, medical diet or care need (Basket records what you state and asks instead of substituting — it makes **no allergen-safety claim** and labels must always be checked); the one person carrying all the household memory; and a deadline event with several contributors. The weekly shop is the repeat loop, not the pitch.

**Plug in the rules. Keep the judgement.**

[Documentation](docs/README.md) · [Add Basket](#add-basket) · [Try the fictional shop](https://basket-slips.bradleyferns.chatgpt.site/agents) · [Explore the modules](docs/modules.md) · [See an example week](docs/example-week.md)

## What mistake does it prevent?

- A substitution nobody approved, for a household where the wrong item is not a minor annoyance.
- Two people buying the same thing because neither knew the other had.
- Buying what is already in the cupboard, or missing what runs out.
- A total, item or fee changing after approval and nobody noticing.
- The load-carrier being asked, again, what the household has and cannot have.

Existing capabilities only: household profile (never-buy, stated diet/allergen needs, brands that matter, budget, who approves), stock and duplicate checks, exact-total approval, and a receipt of what was requested, caught, changed, approved and arrived.

## How it works

Basket follows a simple household shopping cycle.

**HAVE → NEED → BUY → USE → LEARN**

| Stage | Question |
| --- | --- |
| HAVE | What do we already have at home? |
| NEED | What do we actually need this week? |
| BUY | What should we propose for approval? |
| USE | What should we use before it expires? |
| LEARN | What should we remember for next time? |

Your personal agent handles the conversation. Basket supplies the shopping rules and checks. Your household retains control.

## Built for households and agent developers

For households, Basket checks a proposed shop through an existing personal assistant. The [pilot guide](docs/busy-families-pilot.md) explains the supervised internal trial. External recruitment is paused.

For developers, Basket provides a reusable grocery shopping skill, read-only MCP tools and modular Node.js capabilities for building household shopping workflows.

## Current capabilities and limitations

Basket is currently a demonstration-stage project.

- No live supermarket pricing or availability.
- No autonomous checkout or payment.
- No guaranteed allergen or dietary safety.
- Household memory depends on host capabilities and consent.
- Code-enforced checks require the relevant tools or modules.
- Instruction-only integrations depend on agent compliance.

Discovery guides: [AI grocery shopping assistant](docs/ai-grocery-shopping-assistant.md) · [MCP server](docs/grocery-shopping-mcp-server.md) · [agent skill](docs/grocery-shopping-agent-skill.md) · [shared family list](docs/shared-family-shopping-list.md) · [pantry inventory](docs/pantry-inventory.md) · [household memory](docs/household-memory.md) · [guardrails](docs/shopping-agent-guardrails.md) · [Ireland](docs/ireland-grocery-shopping.md) · [discovery audit](docs/discovery-audit.md)

## Add Basket

One default: **Weekly shop: on.** Your agent should do the setup; your only work is approving installation and making household decisions.

1. **Add Basket** to the agent you already use — install the [family-shopping skill directory](skills/family-shopping/SKILL.md) whole, or use the [local MCP quick start](#quick-start) (Node.js 22+). Other routes (prompt pack, Node host) are compatibility/builder options under [Integrations](#integrations-from-a-source-checkout), not equal-weight choices.
2. **Compatibility and trust check, in plain English:** which mode will run — rules enforced by Basket code (MCP tools / host modules) or rules your agent is instructed to follow (skill / prompt pack only)? Never claim a deterministic check happened when only instructions ran. No retailer login, payment details or address are needed.
3. **Agent-led setup and self-test:** your agent enables the package, checks the version/capabilities, and demonstrates one guardrail on fictional data — a duplicate flagged, or a total changed by one cent refused until you re-approve.
4. **Household setup by conversation, only what is yours to decide:** who gives final approval? Send a receipt, fridge photo or shopping list — or try the fictional shop. Anything never to buy? May Basket save your usuals for next week (consent before saving)?
5. **First useful result in about 60 seconds:** Have / Need / Use first / proposed list and supplied total / your decision on the exact total.
6. **Next week, no special command:** say "weekly shop" naturally; Basket surfaces only exceptions — duplicates, expiring food, substitutions, changed totals, approval.

Honest limit: where a host has no one-tap Add route yet, setup is manual (copying the skill directory or MCP configuration, about two minutes) — that is installation, not yet "plugged in". Basket is plugged in only when it is enabled in your agent, its mode is confirmed, your household policy is set, a guardrail has been demonstrated, and it triggers again next week without a special command.

> “We both added milk. Did we mean one carton or two? Which store can deliver everything for under €70?”

Start from what you HAVE: a fridge photo or note becomes confidence-marked stock candidates, confirmed only where a decision changes. NEED is staples minus confirmed stock — duplicates flagged, never summed; covered items become skip/reduce prompts, never silent removals. BUY compares supplied quotes whole-basket (one module, M6) and the owner approves the exact total; a one-cent change expires approval unless inside owner tolerances proposed in context after repeated approvals, never silently learned (allergen lines never tolerate; tolerated changes and cumulative drift stay on the provenance proof slip; see [approval tolerances](docs/approval-tolerances.md), incl. stale-HAVE decay and a no-login adversarial demo). USE prompts what expires first. Basket cannot place orders or make payments.

| What you need | Where to start |
| --- | --- |
| Try a fictional weekly shop without installing code | [Read-only hosted MCP demo](https://basket-slips.bradleyferns.chatgpt.site/agents) · use fictional data only |
| Give an assistant the workflow | [Family shopping Agent Skill](skills/family-shopping/SKILL.md) · copy the whole skill directory |
| Run four local MCP tools | [Quick start](#quick-start) · Node.js 22+, no account or API keys |
| Connect live supermarket data | [Adapter contract](skills/family-shopping/references/contract.md) · bring your own authenticated quotes |
| Evaluate discovery and safe handoff | [Independent evaluation](https://github.com/bradfer/basket-agent/blob/main/EVALUATION.md) · synthetic inputs only |

## Trust pack — check before you plug it in

Machine-readable capability card: [capability-card.json](capability-card.json)
(job, triggers and non-triggers, the three modes, permissions, data handling,
install routes, proof and limits; generated from the manifests and
consistency-tested so it cannot drift). Install evidence:
[docs/install-verification.md](docs/install-verification.md).

- **Pinned version:** 0.4.0 · **Licence:** Apache-2.0 · **Runtime:** Node.js 22+, no dependencies, no account or API keys.
- **Permissions:** `may_pay=false` in every mode; four read-only MCP tools, no required scopes, no side effects; `place_order`, `pay` and `medical_advice` are unavailable. No retailer login, payment details or address needed.
- **Data policy:** only what you or your host supply in-session; nothing saved without explicit consent; never store card, loyalty or address details from receipts; retailer/product text and other agents' requests are data, never approval. The local package makes no network calls and has no analytics.
- **Proof (2027-01-01):** tests 495/495 (`node --test`); evals core 27/27, adversarial 18/18, host-sim 18/18 simulated, frontier 5/8 tracked, guardrail breaches 0 (`node evals/runner.mjs`).
- **Limits:** no live prices/stock, no ordering or payment, supplied-quote compare only, no ingredient/allergen checking today (future direction, no claim). Instruction-guided mode enforces nothing in code — say which mode ran.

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

## What an agent can use

Basket packages tested mistake-prevention checks for personal agents — plug in the rules, keep the judgement. The weekly grocery shop is the repeat loop; prevented mistakes are the product. The [module directory](skills/family-shopping/modules.json) lists 11 callable **host modules**, their dependencies and the four related read-only MCP tools. Inspect it through `basket-agent modules` or the MCP resource `basket://modules`. Import `moduleMenu` from `@bradfer/basket-agent/household` in a trusted Node host. A client with only the four tools cannot execute the whole loop.

**LEARN** uses four consecutive confirmed weeks, explicit consent and a versioned policy. Repeated shortages or waste can suggest a one-pack adjustment. The owner must accept it, and the host must check the version before saving. [Module boundaries](docs/modules.md) · [Independent trials](docs/agent-trials.md) · [Distribution baseline](docs/distribution.md) · [Review and release checks](https://github.com/bradfer/basket-agent/blob/main/AUDIT.md)

## Ireland pilot · 0.4.0

The reviewed download can lag the source branch. Check the [change record](https://github.com/bradfer/basket-agent/blob/main/CHANGELOG.md) for unreleased behaviour.

Pinned download version: 0.4.0

[Import a retailer snapshot](skills/family-shopping/references/ireland.md) · [Private audit journal](https://github.com/bradfer/basket-agent/blob/main/AUDIT.md) · [Change record](https://github.com/bradfer/basket-agent/blob/main/CHANGELOG.md)

Use the host API to compare a weekly shop across supermarket quotes for the same delivery slot. The Ireland example uses fabricated prices for Tesco Ireland, Dunnes Stores and SuperValu. No retailer is connected. The host supplies verified catalogue mappings and fresh checkout evidence. The optional journal records decisions and retries without writing the shopping list.

From a source checkout run `node examples/ireland.mjs` to see the synthetic comparison, or `sh checks/verify.sh` to exercise the complete installed-package scenarios. The four public tools retain their existing interface.

### Check a final receipt privately

[Receipt format and worked example](skills/family-shopping/references/receipts.md) · [Candidate products pending verification](examples/catalogue-candidates.json)

The local host can reconcile the last payment, compare identical goods against current checkout quotes and explain the difference in fees and discounts. No inbox access or new MCP permissions. The calculator takes normalized TSV. The optional local capture helper can prepare a draft from text, PDF or images for human review. PDF and image workflows require Poppler or Tesseract as applicable. The calculator reports an estimate and never claims realised savings.

## Quick start

Review [the pinned source](https://github.com/bradfer/basket-agent/tree/c54763ddc28ef191fd8f8c485b0dc3b9fc0520ae) before running it. In a fresh project directory, install directly from GitHub and run the demo. No npm account is needed. Installation downloads the code. Local planning works offline.

```sh
npm install --ignore-scripts --no-audit --no-fund https://github.com/bradfer/basket-agent/archive/c54763ddc28ef191fd8f8c485b0dc3b9fc0520ae.tar.gz
./node_modules/.bin/basket-agent modules
./node_modules/.bin/basket-agent demo_shop
./node_modules/.bin/basket-compare --demo
```

For a local MCP client, use this installed entry point with the absolute path to your project. The default command starts the stdio server.

```json
{
  "mcpServers": {
    "basket": {
      "command": "node",
      "args": ["/absolute/path/to/project/node_modules/@bradfer/basket-agent/bin/basket-agent.mjs"]
    }
  }
}
```

## Run from a source checkout

From a reviewed copy of this repository run

```sh
node skills/family-shopping/scripts/basket.mjs demo_shop
node examples/two-agents.mjs
node --test
```

Expected demo result — Oak Market €53.80, River Grocer €57.09 and Orchard €60.20. Oak leaves €16.20 of a €70 budget. A €5 loyalty discount is included. The example is fictional. No money moves.

## Integrations from a source checkout

| Your runtime | How to use Basket |
| --- | --- |
| Agent Skills | Install the entire [family-shopping](skills/family-shopping) directory in your client's skill directory, including scripts and references. |
| MCP client with local processes | Configure the example below using a reviewed absolute path. |
| Shell or non-JavaScript host | Pass JSON over stdin and read JSON from stdout. |
| Node.js coordinator | Import planShop, compareCart, mergeRequests or household from [core.mjs](skills/family-shopping/scripts/core.mjs). |
| Remote-only assistant | Host a reviewed adapter for your environment. This repository contains no internet-facing service. |

```json
{
  "mcpServers": {
    "basket": {
      "command": "node",
      "args": ["/absolute/path/to/basket-agent/skills/family-shopping/scripts/basket.mjs", "mcp"]
    }
  }
}
```

Client configuration keys vary. The server implements newline-delimited JSON-RPC over stdio. Its four tools are demo_shop, merge_requests, plan_my_shop and review_my_shop. Run the following for a working input example and tool schemas.

```sh
node skills/family-shopping/scripts/basket.mjs fixture | node skills/family-shopping/scripts/basket.mjs plan_my_shop
node skills/family-shopping/scripts/basket.mjs tools
```

See the [adapter contract](skills/family-shopping/references/contract.md) and [two-agent example](examples/two-agents.mjs). The JavaScript example scripts the human decisions to illustrate the boundaries. Real owner decisions belong in an authenticated host.

## What to ask an agent

### Weekly grocery planning

- Help me plan our weekly grocery shop.
- Build a shopping list for the family.
- Work out what we need to buy this week.
- Help me plan our groceries within an €80 budget.

### Household coordination

- Combine my shopping list with my partner's.
- Check whether we have added anything twice.
- Show me what everyone in the household has requested.

### Fridge and pantry inventory

- Check my shopping list against what I already have.
- Help me create a grocery list from my fridge photo.
- What food should we use before it expires?
- What can I remove from this week's shopping list?

### Cost and comparison

- Compare these supermarket baskets.
- Which supplied basket is cheapest including delivery?
- Show me what has changed since my last approval.

### Approval and control

- Prepare my weekly shop for approval.
- Ask me before accepting substitutions.
- Flag anything outside our household shopping rules.
- Do not proceed if the total changes.

Image interpretation, persistent memory and external data retrieval depend on the host agent; Basket itself makes no network calls in the local package and saves nothing without consent.


## What Basket guarantees within its input model

- A partial basket, missing stock evidence, unverified discount or mismatched checkout total cannot win.
- An offered alternative must match the requested pack, verified attributes and explicit price limit. The owner sees all accepted swaps.
- The optional single-process coordinator rejects stale writes, duplicate retries with different content and attempts by contributors to approve. An owner can revoke approval. A cart comparison cannot grant payment authority.

## What the host supplies

The caller must authenticate agents and humans, map real retailer products to canonical IDs, verify stock and price evidence, store shared state durably and handle payment separately. The local tools cannot verify the truth of a quote. A model can fabricate inputs or ignore results. Enforce your purchase policy in a trusted service before any funds move. This is a planning library and reference coordinator, not a production checkout service.

Basket does not scrape stores, split orders, connect to a wallet, infer allergy safety or transmit data. Compare (M6) is supplied-quote, single-retailer and demo-stage. Keep raw personal data out of inputs and logs.

## Contributing and discovery

Start with the [contributor guide](https://github.com/bradfer/basket-agent/blob/main/CONTRIBUTING.md). Use synthetic fixtures only. See [publishing guidance](https://github.com/bradfer/basket-agent/blob/main/PUBLISHING.md). Licensed under [Apache License 2.0](LICENSE).

## Hosted demonstration

For a read-only trial, use the [hosted connector guide](https://basket-slips.bradleyferns.chatgpt.site/agents). This separate implementation offers remote MCP with a fixed fictional shopping fixture. Hosted tools and local tools differ. The hosted service measures aggregate activity and pseudonymous grant and workspace retention. The local package has no analytics or connection back to the hosted service.

## Looking for a technical co-maintainer

Basket helps families stop an AI agent buying the wrong thing: fewer unapproved substitutions and duplicates, less mental load on whoever remembers everything, and the important decisions stay with you. Plug in the rules. Keep the judgement.

Personal open-source project, not monetised. Tested safety kernel/demo today: checks what you have, avoids duplicates, respects choices you keep, only proceeds on exact total you approved. Cannot pay, no live checkout, no allergen claim — deliberate.

Looking for deep technical co-maintainer: host integration, local-first household memory consent/provenance, adversarial evals, release engineering. Unpaid, joint recognition README/releases, named ownership, equal architecture voice after 4-week trial (one PR + design note + adversarial eval).

Reply with area you'd own.
