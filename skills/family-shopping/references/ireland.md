# Ireland pilot · 0.2.0

This is a host-side import format for authorised snapshots. There are no retailer API clients, agreements or live price feeds. All example values are invented. Never use the examples to infer actual prices, availability or retailer rankings.

Run `node examples/ireland.mjs` from source. For an installed package use:

```js
import {importIreland} from '@bradfer/basket-agent/ireland'
const result = importIreland({policy, catalogue, feeds, simulation})
```

The trusted host must verify evidence before calling. A boolean supplied by a model proves nothing. Keep catalogue management, retailer credentials and the owner UI outside MCP. Use fresh independent retailer read-back for cart review.

- Use the [policy and quote contract](contract.md) with EUR cents. Set simulation explicitly on both the batch and each feed. Never promote simulation data into a live batch.
- The catalogue is a reviewed list of {store, native, id, sku, pack, claims, verified}. Use store codes tesco-ie, dunnes-ie or supervalu-ie. Native is the retailer product key. ID is the requested product. SKU equals ID for an exact match or names a permitted alternative. Store and native together must be unique. Use short ASCII letters, numbers, underscores and hyphens for identifiers. No fuzzy title matching.
- Each feed is a complete quote using a store code, distinct quoteId, verified flag, simulation flag and lines of {native, pack, qty, unit, stock}. Obtain timestamps, context, checkout totals, discount eligibility and charges independently from an authorised source. Supply the quote for the current basket revision. Never relabel an old quote. See examples/ireland.mjs for a synthetic generator.
- Single measured packs use L/ml, kg/g or each. Unrecognised pack labels must match exactly. No inference across multipacks, densities or variable weights. Prices are positive integer cents per pack. Display unit prices are rounded to the nearest cent before basket-level discounts. Rank using complete checkout totals. Use the exact output store label for policy.usual.
- Inspect audit for all exclusions, including dropped stores. Only eligible quotes are returned. An empty result blocks planning. A malformed batch may throw and must stop the workflow. Log only the reason code. Do not log raw evidence, carts or household identifiers.
- The caller must persist audit events privately. The module cannot attest to the source, authenticate a participant, infer dietary safety, persist approval or buy anything.
