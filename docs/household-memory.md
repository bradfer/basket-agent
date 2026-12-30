# AI household memory

## Problem

Re-explaining usuals weekly transfers work back to the family.

## Household scenario

Usuals remembered only after consent; a hold must stay a hold.

## Example request

> Remember our usuals, but ask before saving anything new.

## Expected Basket behaviour

Profile-only by default, consent before saving, provenance, correctable/deletable, host-dependent.

## Install or integrate

Add the [family-shopping skill](../skills/family-shopping/SKILL.md) whole to an agent that supports skills, or run the local MCP tools from a reviewed checkout (Node.js 22+; see [README quick start](../README.md#quick-start)). Verify with the fictional demo before using household data.

## Limitations

Demonstration-stage: no live supermarket pricing or availability, no autonomous checkout or payment, no guaranteed allergen or dietary safety. Household memory and image interpretation depend on the host and on consent. Code-enforced checks require the relevant tools/modules; instruction-only integrations depend on agent compliance.

## Related

[Modules](modules.md) · [Example week](example-week.md) · [Household policy](household-policy.md) · [Discovery audit](discovery-audit.md) · [Capability card](../capability-card.json)
