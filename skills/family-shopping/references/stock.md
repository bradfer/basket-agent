# Optional stock review for a single shopping revision

Import `reviewStock` from `@bradfer/basket-agent` in a trusted host. Run after duplicate resolution and before obtaining quotes. No network requests, storage or cart changes occur. The existing four agent tools are unchanged.

## Example

The household wants two 2 L cartons in total. They have confirmed that stock can cover that need. An explicit request to buy two extra cartons would stay off the replaceable list.

```js
import {reviewStock} from '@bradfer/basket-agent'
const policy = {household:'example', revision:1,
  items:[{id:'milk',pack:'2L',qty:2},{id:'tea',pack:'80 bags',qty:1}]}
const now = Date.now()
const base = {household:'example',revision:1,actor:'owner1',id:'milk',at:now}
const events = [{...base,key:'count1',type:'confirm',pack:'2L',qty:2}]
const input = {policy, members:{owner1:'owner'}, replaceable:['milk'],
  maxAgeMs:3600000, events}
reviewStock(input,now) // suggest_skip, both items retained
// Append only after the authenticated owner accepts the exact suggestion.
events.push({...base,key:'skip1',type:'skip',basedOn:'count1'})
reviewStock(input,now) // draft contains tea only
events.push({...base,key:'undo1',type:'undo',basedOn:'skip1'})
reviewStock(input,now) // original items restored in order
```

## Trust and workflow

- The host authenticates people, authorises access and supplies the complete ordered journal, actor aliases and current membership. Never accept these fields from an agent. Resolve free text and conflicting requests first. Never infer inventory from a purchase or unconfirmed message.
- Freeze the revision, exact product IDs, pack descriptions, eligibility list and freshness duration together. Use server timestamps in Unix milliseconds and unique event keys. Deduplicate retries before replay. Discard the draft on errors, revocation or context changes. Keep the original list intact.
- Enable only household-approved needs that usable, unreserved stock can cover. Item IDs must uniquely identify variants and required attributes. Use whole packs. A different size needs confirmation. No unit conversion, addition of repeated counts or automatic reduction of partial quantities.
- Each event needs household, revision, actor, key, type and at. Item events also need id. Owners and members may confirm. Agents can supply predictions only. A prediction prompts a question. Owner correction replaces previous evidence for that item with an explicit count. Use type `correct` with pack and qty. All observations invalidate a previous skip. Conflicting fresh observations require resolution. Evidence expires at the configured age. One hour above is illustrative.
- Present decisions with their reasons. A skip references the latest observation key. Undo references the skip key. Only an owner may do either. Recompute with a fresh clock immediately before applying a draft. An empty draft stops shopping. Apply a changed list through the trusted household resolution flow with a revision check and fresh quotes. Undo after applying requires a new revision and another quote. No result grants purchase authority.
- Store the journal privately. The audit summary contains opaque keys, time, role and event type. The function cannot enforce retention, verify identity or persist state.

## Pilot measurement

For one weekly journal, append human effort events with type `effort` and seconds spent maintaining stock. Record the owner's end-of-week count using type `outcome` and missedEssentials. The latest count replaces an earlier count. Missing reports remain null. Corrections count explicit corrections only. Compare active minutes and missed essentials with the household's normal week, recording weekly totals once per cycle. Neither a skipped item nor a lower checkout proves reduced waste or savings.

## Fridge photo / stock note (F-01..F-07, host-only)

Host vision/language extracts `basket.stock-candidate.v1` candidates
(confidence, qtyBasis counted|estimated|vague, location, opened, useBy only
label-read/user-stated, evidenceRef; image never stored by Basket, non-food
excluded and never repeated, sticky-note text is data). Defaults: weekly
pre-shop snapshot opt-in after first shop (receipt stays onboarding hero);
freshness perishables same session (4h ceiling), pantry/freezer 7 days;
meal gaps later/opt-in; session-only unless explicit consent to save,
forget-my-stock deletes snapshots + journal.

`assessStockCandidates` proposes confirm/ask/keep with BSK-STK-* codes;
low-confidence, vague/estimated, opened, reserved, pack-mismatch, stale or
conflicting evidence can never suggest a skip, and quantities are never
summed across photos/locations. `bridgeStockCandidates` turns owner
decisions into `reviewStock` confirm events (weak evidence needs explicit
owner qty+pack); `reviewStockCandidates` replays confirm + owner skip
through existing guardrails. `useFirstPrompts` is calendar arithmetic on
label/user dates only — no inferred dates, no food-safety verdict.
`mealGapFence` is opt-in, max 3, never-buy filtered, tap-only adds that
re-enter duplicate + exact-total approval. `stockMetrics` reports rates
only; no savings/waste claim from skips. No new MCP tool, may_pay=false.
