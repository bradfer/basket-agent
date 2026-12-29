<!-- Generated from docs/ by checks/sync-docs.mjs. Edit the docs/ copy, then run: node checks/sync-docs.mjs --write -->

# Example week — synthetic family, Weekly loop bundle

Synthetic only; no real household data. Two working parents, kids, policy preset `two-working-parents-kids`.

- **HAVE (M2):** Parent A sends a fridge note: eggs 12, milk 2L, chicken 1kg use-by Tuesday, pasta sauce use-by Friday, half loaf bread. Candidates confirmed in one message; vague items marked assumed.
- **NEED (M1+M3):** Staples check: milk/eggs covered; bread below minimum. Parent B's agent adds milk + strawberries (M11 contributor). Milk duplicates confirmed stock → skip prompt, owner accepts skip. Quantities never summed.
- **BUY (M5+M7):** List = bread, strawberries, spinach. Supplied prices compared whole-basket if quotes exist (M6); otherwise list returned unresolved with what is missing. Owner approves exact total on the approval slip; a 1-cent change would expire it.
- **USE (M4):** Midweek prompt: chicken use-by Tuesday first, pasta sauce Friday. Meal-gap suggestion max 3, tap-only add.
- **LEARN:** 30-second check: what ran out / was wasted. Usuals updated only with owner confirm. Trace (M9) shows flag → confirm → skip → approve, redacted.
- **Proof:** receipt reconciled against the slip (M8); variance explained or flagged. `may_pay=false` throughout — checkout was the owner's, separately.
