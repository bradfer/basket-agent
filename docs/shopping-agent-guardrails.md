# AI shopping agent guardrails

## Problem

Approval quietly travelling with a changed basket loses ownership.

## Household scenario

Substitution, slot or total changes after the owner said yes.

## Example request

> Ask me before accepting substitutions or total changes.

## Expected Basket behaviour

Exact-total default, protected choices always ask, receipt proves approved vs arrived.

## Install or integrate

Add the [family-shopping skill](../skills/family-shopping/SKILL.md) whole to an agent that supports skills, or run the local MCP tools from a reviewed checkout (Node.js 22+; see [README quick start](../README.md#quick-start)). Verify with the fictional demo before using household data.

## Limitations

Demonstration-stage: no live supermarket pricing or availability, no autonomous checkout or payment, no guaranteed allergen or dietary safety. Household memory and image interpretation depend on the host and on consent. Code-enforced checks require the relevant tools/modules; instruction-only integrations depend on agent compliance.

## Related

[Modules](modules.md) · [Example week](example-week.md) · [Household policy](household-policy.md) · [Discovery audit](discovery-audit.md) · [Capability card](../capability-card.json)
