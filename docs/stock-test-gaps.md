# Stock test gaps G-01..G-06 (26 Dec 2026)

Found by testing Basket against a real spoken stock note (eggs, milk,
chicken use-by Tuesday, marinated pork in freezer, strawberries, chocolate
sauce, bread, rice, spinach, spinach pasta, pasta sauce use-by Friday;
vague Tesco bag sizes; no shopping list; "always needed" staples unstated).

| Gap | Fix | Guardrail kept |
|---|---|---|
| G-01 No staples profile | `staplesProfile` / `forgetStaples` | Session-only unless explicit consent; duplicate staples conflict, never merged |
| G-02 Vague pack sizes | `resolveVaguePack` / `confirmAssumedPack` + `PACK_DEFAULTS` | Assumption labelled, `canCover=false` until owner confirms qty+pack |
| G-03 No photo confidence flow | `photoConfidenceFlow` | Groups show/confirm/ask; flow itself confirms and covers nothing |
| G-04 Use-first was prompts only | `useFirstMealPlan` + templates | Fires only when all core ingredients in hand; earliest use-by first; no safety verdict |
| G-05 No list generation | `generateShoppingList` | Below-minimum + tapped adds only; unknown stock = question; covered = suggested skip for owner |
| G-06 Pilot metrics thin | `pilotMetrics` | Rates + sample size; <10 shops = insufficient; guardrails must be 0; no savings/waste claim |

All host-only (`staples.mjs`, exported from core), no new MCP tool, no live
prices/stock, `may_pay=false` everywhere. Reason codes `BSK-STK-*` added.

Verification: 239 tests pass; eval dataset 2026-12-26.3 core 27/27,
adversarial 18/18, host-sim 18/18 simulated, frontier 3/8 tracked,
guardrail breaches 0.

Still not fixed (honest): real photo accuracy (frontier), live prices/shop,
human pilot numbers. Pack defaults are typical-size assumptions to confirm,
not retailer-verified sizes.
