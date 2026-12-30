# Basket — busy-families core (experiment)

Original, dependency-free helpers for busy households doing a weekly shop.
This is an experiment module: pure functions, no I/O, no network, no storage.

## Ground rules (enforced in code, covered in tests)

1. **Money is integer cents.** Fractional or negative cents throw a
   `TypeError`; they are never rounded into existence.
2. **Silence never authorises.** Missing consent, a missing `needed: true`,
   or an unanswered prompt is a refusal or an unknown — never a yes.
3. **Unknown stays unknown.** Anything not supplied is reported as unknown
   (null totals, named in `unknown` / `unknownComponents`), never as `0`
   or "free" or "still true".
4. **No payment, no live prices, no allergen claim.** Every figure is
   household-supplied. Nothing here buys anything. `protectedItems` are
   household-stated preferences only; this module does not verify them for
   allergen or any other safety purpose.

Every result carries `limits: BASKET_BUSY_FAMILIES_LIMITS` restating these.

## Files

| File | What it is |
| --- | --- |
| `busy-families.mjs` | The module (ESM, no dependencies). |
| `busy-families.test.mjs` | `node:test` suite — run with `node --test busy-families.test.mjs`. |
| `README.md` | This file. |

## API

### `sixtySecondCheck({ have, need, holds, useFirst })`

The 60-second pre-shop check. Items are strings or objects with
`name`/`label`/`id`; matching is case/space-insensitive with light
singularisation (`Eggs` ~ `egg`) — a prompt to check, not a product match.

Returns `cleanNeed` (the need list with exclusions removed) plus an
explained exclusion list for each reason: `duplicates` (already in the
house), `holdsExcluded` (explicitly on hold — a hold beats a duplicate),
`useFirstExcluded` (use what's open first), and `repeatedInNeed`.
`useFirstPrompts` turns the use-first list into plain prompts. Any list not
supplied lands in `unknown` and makes `complete: false` — the check will
not claim "no duplicates" about a list it never saw. A clean list never
authorises a purchase: `authorised: false`,
`nextStep: "household-confirmation-required"`.

### `dealSenseTrueCost({ ... })`

True cost from household-supplied figures only (all integer cents):
`basketTotalCents` (aliases `subtotalCents`, `itemsTotalCents`),
`deliveryFeeCents`, `serviceFeeCents`, `otherFeesCents`,
`expectedWasteCents`, `duplicateCostCents`, plus attention —
`attentionMinutes` × `attentionValueCentsPerMinute` (the household's own
value for its time; either half missing leaves attention cost unknown).

Returns per-component figures, `knownCostCents`, and `trueCostCents`
(`null` while any component is unknown — the total is never understated
by treating unknown as free).

**Threshold padding refusal:** with `freeDeliveryThresholdCents` and
`paddingItems: [{ name, priceCents, needed }]`, padding is refused
(`recommendation: "refuse-padding"`, with per-item reasons) unless *every*
padding item is explicitly `needed: true`. `needed: false` and a missing
flag both refuse. Even genuinely needed items only produce a suggestion
for the household to confirm. With a gap and no padding proposed the
recommendation is `do-not-pad-to-threshold`.

### `freshnessGroupedPrompts({ facts, now?, defaultDecayDays? })`

Household facts go stale. Each fact — `{ id?, label/name, group/category?,
confirmedAt/lastConfirmedAt?, decayDays/staleAfterDays? }` — is classified
`fresh`, `stale`, or `unknown` (undated, no decay window, invalid or
future date). Unknown is never assumed current, and silence never
refreshes a fact.

Stale and unknown facts are grouped by category into **one prompt per
group** (`prompts`), so the household gets a few grouped asks instead of a
drip of questions. Each fact also carries `ageDays` and a `freshnessScore`
(1 → 0 across its decay window; `null` when unknown). A bare facts array
is accepted too.

### Household Pack: template, export, delete

- `HOUSEHOLD_PACK_TEMPLATE` — the frozen empty pack: `schema`
  (`basket.household-pack`), `schemaVersion`, `generation: 0`,
  `household`, `have`, `need`, `holds`, `useFirst`, `facts`,
  `preferences`, `protectedItems`, `notes`.
- `createHouseholdPack(overrides?)` — a fresh mutable pack from the
  template plus overrides, shape-validated.
- `householdPackExport({ pack, consent, exportedAt? })` (or
  `householdPackExport(pack, consent)`) — exports the pack completed from
  the template as a JSON string, **only with explicit consent**: `true` or
  `{ export: true }`. Anything else (`undefined`, `"yes"`, `{ delete: true }`,
  …) returns `{ ok: false, refused: true, json: null }`. `exportedAt` is
  caller-supplied or `null`; no timestamp is invented.
- `householdPackDelete({ pack, consent })` (or positional) — only with
  explicit consent (`true` or `{ delete: true }`). On success it returns
  the empty template with **`generation` incremented by one**, so a later
  sync can tell the empty pack is newer than the deleted one instead of
  resurrecting it. Without consent the pack is returned unchanged and
  nothing is deleted.

### `pilotReport({ sessions, protectedBreaches? })`

Household-first pilot scoring. Each session may carry before/after pairs
for **mental load**, **minutes**, **duplicates** and **asks**
(`mentalLoadBefore/After`, etc., or `{ before, after }` objects),
`carriedBy` (who carried the work), and `protectedBreaches`. A single
aggregate object with the same fields is also accepted.

- Per measure: totals, `delta`, `improvement`, `improvementPct`. Missing
  measures stay unknown and are never scored as zero or as improvement.
- `score` (0–100): per known measure, 50 = no change, 100 = eliminated,
  0 = doubled or worse; averaged over known measures, `null` if none.
  **Spend is deliberately not scored** (`spendScored: false`).
- `whoCarried`: counts, shares, unknown count, and a `loadConcentrated`
  flag when one person carried every known session — a "win" that just
  shifts the load is named, not hidden.
- **Protected breaches must be zero.** Any breach →
  `verdict: "fail-protected-breach"`, `pass: false`, whatever the score.
  Unknown breaches → `inconclusive-unknown-protected-breaches`,
  `pass: null` (unknown is not zero). Otherwise `promising`
  (score ≥ 60, or `promising-but-load-concentrated`), `mixed` (≥ 50), or
  `not-helping` (< 50).

## Example

```js
import {
  sixtySecondCheck,
  dealSenseTrueCost,
  freshnessGroupedPrompts,
  createHouseholdPack,
  householdPackExport,
  householdPackDelete,
  pilotReport,
} from "./busy-families.mjs";

const check = sixtySecondCheck({
  have: ["Eggs", "rice"],
  need: ["egg", "milk", "bread"],
  holds: ["bread"],
  useFirst: [],
});
// check.cleanNeed -> ["milk"]; duplicates and holds explained separately.

const cost = dealSenseTrueCost({
  basketTotalCents: 4000,
  deliveryFeeCents: 399,
  serviceFeeCents: 100,
  otherFeesCents: 0,
  expectedWasteCents: 250,
  duplicateCostCents: 180,
  attentionMinutes: 20,
  attentionValueCentsPerMinute: 25,
  freeDeliveryThresholdCents: 5000,
  paddingItems: [{ name: "candle", priceCents: 1200 }], // no needed:true
});
// cost.trueCostCents -> 5429
// cost.recommendation -> "refuse-padding" (silence never authorises)

const pack = createHouseholdPack({ need: check.cleanNeed });
householdPackExport({ pack, consent: { export: true } }).json; // JSON string
householdPackDelete({ pack, consent: { delete: true } }).pack; // empty, generation 1
```

## Non-goals

No checkout or payment path, no live retailer prices or availability, no
allergen/diet safety verification, no persistence, no messaging. This
module prepares lists, costs, prompts and reports for a household (or its
agent) to confirm — the household keeps the judgement.
