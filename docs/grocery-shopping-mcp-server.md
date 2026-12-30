# Grocery shopping MCP server

## Problem

An MCP host needs household shopping checks without checkout authority.

## Household scenario

Agent proposes a basket whose total changed by one cent after approval.

## Example request

> Prepare my weekly shop for approval and do not proceed if the total changes.

## Expected Basket behaviour

Four read-only MCP tools return planning/review results; changed totals stop for re-approval.

## Install or integrate

Add the [family-shopping skill](../skills/family-shopping/SKILL.md) whole to an agent that supports skills, or run the local MCP tools from a reviewed checkout (Node.js 22+; see [README quick start](../README.md#quick-start)). Verify with the fictional demo before using household data.

## Limitations

Demonstration-stage: no live supermarket pricing or availability, no autonomous checkout or payment, no guaranteed allergen or dietary safety. Household memory and image interpretation depend on the host and on consent. Code-enforced checks require the relevant tools/modules; instruction-only integrations depend on agent compliance.

## Related

[Modules](modules.md) · [Example week](example-week.md) · [Household policy](household-policy.md) · [Discovery audit](discovery-audit.md) · [Capability card](../capability-card.json)
