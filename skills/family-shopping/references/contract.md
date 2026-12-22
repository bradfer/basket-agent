# Input contract 0.1

Run `node scripts/basket.mjs fixture` for an executable fictional example with fresh timestamps. Run `node scripts/basket.mjs tools` for tool schemas. All operations are local. For stdio, run `node scripts/basket.mjs mcp`.

## Money, identity and time

All monetary values are nonnegative integer minor units in the given three-letter currency. Use an opaque household ID and destination token. Never include an address, payment credential, loyalty number or session token. Use epoch milliseconds. The maximum quote lifetime is 30 minutes. Adapters must provide authentic capture and expiry times. Never renew a quote by changing timestamps.

## Tool inputs

- **demo_shop** accepts an empty object and returns simulated results.
- **merge_requests** takes requests with unique requestId, authenticated actor alias, canonical id, pack and qty. The grouping tool cannot authenticate the actor. An authenticated coordinator assigns it. Two rows with the same id need a single human decision even if the packs differ.
- **plan_my_shop** takes policy and quotes. Both sides carry matching household, revision, currency, destination, method and slot. Method is delivery or collection. Policy includes limit, category caps keyed by category, items and optionally usual store and switchSaving. Caps apply to goods before order-level discounts. Every item has a unique canonical id, category, exact pack token, integer qty and requires array. Explicit alternatives are objects with sku and maxUnit. Unknown required attributes block matching.
- Each quote needs a unique store, quoteId, at, expires, fees, minimum, basis set to goods_before_discount, discount, discountVerified, checkout and lines. Supply confirmed zero amounts explicitly. Positive discounts require verified eligibility. Each line has id, sku, pack, qty, stock, unit and claims. Normalize exact products to sku equal to id only after independently checking identity and attributes. Unit is the payable pack price before order-level discounts. Include all mandatory charges once. Exclude unresolved variable weights, unsupported discounts and uncertain fees. Preserve a private native SKU mapping for retailer handoff.
- **review_my_shop** takes the same policy and quotes plus cart. Compare against the exact normalized recommendation object including line order, quote ID, destination, slot, expiry, quantities and totals. Supply actual retailer read-back evidence. Never echo the proposed cart as proof.

## Decision contract

An incomplete quote is excluded. If none qualifies the result is blocked. Otherwise choose the cheapest complete store, retaining the usual store on ties or if savings are below the configured threshold. Never call a single eligible result the cheapest in the market. A recommendation requests owner review. No tool authorizes payment.

## Host boundary

The optional household function is an in-memory reference for a trusted, serial coordinator. Keep it outside agent tools. The host maps authenticated identities to roles, owns the policy and authenticates human decisions. The owner resolving requests supplies the complete replacement list. Re-fetch quotes after resolution. Retry an action with the same key and same payload. An edit or revocation invalidates approval. consume compares a fresh normalized read-back once and consumes approval even on mismatch. Check for current stock, expiry, policy, rights and price again before any external action.

This example does not supply durable storage, locking across processes, authentication, externally verifiable approvals, fraud controls or a payment service. For multiple machines use one trusted authority with transactional revision checks, expiry, durable idempotency records, revocation, authenticated UI and audit storage. Never load the host authority into an untrusted assistant process. Treat inputs as bounded, schema-validated adapter data. Validate at the network boundary before calling this local library.
