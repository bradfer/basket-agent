# AI grocery shopping assistant

## Problem

Busy families re-decide the same weekly shop and buy duplicates.

## Household scenario

Two working parents both add milk; rice is already covered; olive oil is a Saturday hold.

## Example request

> Help me plan our weekly grocery shop and flag duplicates.

## Expected Basket behaviour

Basket checks have vs need, use-first, holds and exact-total approval; it does not order or pay.

## Install or integrate

Add the [family-shopping skill](../skills/family-shopping/SKILL.md) whole to an agent that supports skills, or run the local MCP tools from a reviewed checkout (Node.js 22+; see [README quick start](../README.md#quick-start)). Verify with the fictional demo before using household data.

## Limitations

Demonstration-stage: no live supermarket pricing or availability, no autonomous checkout or payment, no guaranteed allergen or dietary safety. Household memory and image interpretation depend on the host and on consent. Code-enforced checks require the relevant tools/modules; instruction-only integrations depend on agent compliance.

## Related

[Modules](modules.md) · [Example week](example-week.md) · [Household policy](household-policy.md) · [Discovery audit](discovery-audit.md) · [Capability card](../capability-card.json)
