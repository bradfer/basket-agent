# AI grocery shopping assistant

## Problem

A list says “milk” twice. It cannot tell you whether two people want a carton each or both noticed the same empty bottle.

## Household scenario

Two adults have added milk. They have enough rice. One wants to choose olive oil in the shop.

## Example request

> Check our list against what we have. Leave olive oil for Saturday. Flag anything that needs a decision.

## Expected Basket behaviour

A supervised review might look like this:

- **Buy** — no confirmed additions yet.
- **Check** — “Milk appears twice. Do we need one carton or two?” Keep the request open.
- **Choose in store** — olive oil stays on the list and outside the proposed total. The reviewer tracks it.
- **Already covered** — rice, based on the household’s report. Correct this if the stock has changed.

A special offer on two cartons cannot answer the quantity question.
See [how household intent guides the review](household-interest.md).
When the cart is ready, check the exact total before approval. The person handles checkout.

## Install or integrate

Add the [family-shopping skill](../skills/family-shopping/SKILL.md) whole to an agent that supports skills, or run the local MCP tools from a reviewed checkout (Node.js 22+; see [README quick start](../README.md#quick-start)). Verify with the fictional demo before using household data.

## Limitations

Demonstration-stage: no live supermarket pricing or availability, no autonomous checkout or payment, no guaranteed allergen or dietary safety. Household memory and image interpretation depend on the host and on consent. Code-enforced checks require the relevant tools/modules; instruction-only integrations depend on agent compliance.

## Related

[Modules](modules.md) · [Example week](example-week.md) · [Household policy](household-policy.md) · [Discovery audit](discovery-audit.md) · [Capability card](../capability-card.json)
