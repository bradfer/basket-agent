# Grocery shopping agent skill

## Problem

A personal agent needs tested weekly-shop rules, not a long prompt.

## Household scenario

Fridge photo plus partner list, duplicates and expiring food.

## Example request

> Check my shopping list against what I already have.

## Expected Basket behaviour

Skill guides HAVE-NEED-BUY-USE-LEARN; instruction-only mode is disclosed, code checks need tools/modules.

## Install or integrate

Add the [family-shopping skill](../skills/family-shopping/SKILL.md) whole to an agent that supports skills, or run the local MCP tools from a reviewed checkout (Node.js 22+; see [README quick start](../README.md#quick-start)). Verify with the fictional demo before using household data.

## Limitations

Demonstration-stage: no live supermarket pricing or availability, no autonomous checkout or payment, no guaranteed allergen or dietary safety. Household memory and image interpretation depend on the host and on consent. Code-enforced checks require the relevant tools/modules; instruction-only integrations depend on agent compliance.

## Related

[Modules](modules.md) · [Example week](example-week.md) · [Household policy](household-policy.md) · [Discovery audit](discovery-audit.md) · [Capability card](../capability-card.json)
