# Basket Agent

Family grocery shopping guardrails for personal agents. Compare the full cost of a weekly shop, reconcile requests from multiple people and flag a changed cart before checkout.

**Bring your own agent, retailer data and trusted approval flow.** The package runs locally with Node.js 22 or later. No hosted account, API key, network access or package installation is required. Apache-2.0.

## Try a fictional shop in 30 seconds

From a reviewed copy of this repository run

```sh
node skills/family-shopping/scripts/basket.mjs demo_shop
node examples/two-agents.mjs
node --test
```

Expected demo result — Oak Market €53.80, River Grocer €57.09 and Orchard €60.20. Oak leaves €16.20 of a €70 budget. A €5 loyalty discount is included. The example is fictional. No money moves.

## Choose an integration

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

> Combine our grocery requests. If we both requested milk, check whether we meant two packs in total. Compare complete delivered quotes using my budget and verified discounts. Show me any swaps and the exact total before checkout.

## What Basket guarantees within its input model

- A partial basket, missing stock evidence, unverified discount or mismatched checkout total cannot win.
- An offered alternative must match the requested pack, verified attributes and explicit price limit. The owner sees all accepted swaps.
- The optional single-process coordinator rejects stale writes, duplicate retries with different content and attempts by contributors to approve. An owner can revoke approval. A cart comparison cannot grant payment authority.

## What the host supplies

The caller must authenticate agents and humans, map real retailer products to canonical IDs, verify stock and price evidence, store shared state durably and handle payment separately. The local tools cannot verify the truth of a quote. A model can fabricate inputs or ignore results. Enforce your purchase policy in a trusted service before any funds move. This is a planning library and reference coordinator, not a production checkout service.

Version 0.1 compares complete single-retailer baskets. It does not scrape stores, split orders, connect to a wallet, infer allergy safety or transmit data. Keep raw personal data out of inputs and logs.

## Contributing and discovery

Run node --test before submitting changes. Use synthetic fixtures only. See [publishing guidance](PUBLISHING.md). Licensed under [Apache License 2.0](LICENSE).

## Hosted demonstration

For a read-only trial, use the [hosted connector guide](https://basket-slips.bradleyferns.chatgpt.site/agents). This separate implementation offers remote MCP with a fixed fictional shopping fixture. Hosted tools and local tools differ. The hosted service measures aggregate activity and pseudonymous grant and workspace retention. The local package has no analytics or connection back to the hosted service.
