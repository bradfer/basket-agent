<!-- Generated from docs/ by checks/sync-docs.mjs. Edit the docs/ copy, then run: node checks/sync-docs.mjs --write -->

# Household policy — your rules, your file (M10)

One named, versioned, user-owned artefact holds everything a family customises, so two parents' agents share the same rules and the family can move hosts (Claude → Muse → ChatGPT) without re-teaching a prompt.

Example: the example policy in the full repository (`examples/household-policy.example.json`) (`basket.household-policy.v1`).

Fields: roles (owner/contributors, no per-child tracking), modules enabled, staples + pack defaults + minimums, never-buy, intent targets, budget, approval rules (owner-only, exact total, any change expires), freshness windows, meal-gap on/off, sharing scope.

Rules:
- **Intent and diet/allergen needs are user-stated only.** "Always have fruit / a protein for two dinners" is a stock target the owner wrote; "gluten-free" in policy means the agent checks have/need/buy against it and asks where evidence is missing. Basket never infers health, allergy, religion or nutrition advice from fridge contents, and makes no allergen-safety claim: no retailer/aggregator ingredient API is connected today, so owners verify ingredients and labels. Ingredient-level checking is the direction, not a current capability.
- **Changes are owner-approved, versioned and traced.** An agent may suggest a policy change as a candidate; it never silently edits policy.
- **Presets are starting points, not profiling:** `two-working-parents-kids` (default example), `single`, `shared-house`. Edit freely.
- **Sharing scope:** share list, stock and policy between household agents; never share payment, address or child data.
- **Export/import:** policy + usuals + stock journal + traces (redacted option) form the portable household pack.
- `may_pay=false` always. Policy cannot grant payment authority.
