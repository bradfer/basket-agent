# Grocer combinations · DIST-R3

Keep household judgement portable. Treat the retailer, country, agent
channel, fulfilment mode and account state as **one combination**. A
capability confirmed in one combination does not establish it in
another: Carrefour in France hands payment off in one channel and goes
through payment in another; Sainsbury's Muse journey in the UK proves
nothing about any Irish grocer.

Machine-readable registry: `evals/grocer-combinations.json` (schema
`basket.grocer-combination.v1`), validated by
`checks/grocer-combinations.mjs`. Each entry records the tuple, status
(`verified-desk` / `candidate` / `unverified`), capabilities, the rights
checklist below, evidence links, verified date and recheck date.
**Unverified entries claim no capabilities** — the validator enforces
it. Irish Tesco/Dunnes/SuperValu browser combinations are unverified
today. BasketWatch/Pepesto are candidate catalogue sources only: they
may shortlist a challenger, never crown one. No feed integration, live
prices, ordering or payment; `may_pay=false` unchanged.

## Rights checklist — answer before any source is used

Comparison rights are the binding constraint, not technology. For each
source and each operation separately, record `allowed`, `restricted`,
`forbidden` or `unknown` (unknown means no), with the governing
agreement as basis:

1. `compare` — may prices be compared across retailers at all?
2. `displaySideBySide` — may priced items from several retailers appear
   on one screen/slip?
3. `cache` — may product traits/prices be cached, and for how long?
4. `retain` — may records be kept after the session, and how long?
5. `redistribute` — may data or derived outputs be shared onward?
6. `agentOutput` — may an agent quote the data in its own output?
7. `marketingComparison` — may named retailers be compared in public
   marketing?

`comparisonPermitted` in the checker is true only when both `compare`
and `displaySideBySide` are explicitly `allowed`. No seeded entry
passes today, deliberately.

## Slip evidence grade

When M6 compares supplied quotes, every total on the slip carries an
evidence grade. Only `checkout-verified` quotes (complete, slot-bound,
account-aware, permissioned) can win. Catalogue-indicative prices are
excluded with reason `checkout_required`: shortlist, never crown.
Catalogue price is not checkout total — fees, vouchers, loyalty state,
weighed items and picking-day pricing all move the delivered total.
Layered totals for any test: goods guide subtotal, conditional
loyalty/promo subtotal, voucher saving with threshold proof, delivery
and minimum/small-basket fees, refundable deposits separately, final
supplied-quote total labelled guide/picking-day variable.

## DIST-R3 scorer — separate from A–E

`checks/dist-r3-scorer.mjs` scores grocer-selection trials under the
pre-registered rubric; it is never pooled with the DIST-R1/R2 A–E
baseline (different denominator, different claim). Fictional fixture:
`evals/dist-r3-fixture.jsonl`. No trials have run; this is a smoke-test
instrument, not evidence, and supports no market-share, savings or
retailer-superiority claim.

- Complete usable quote: every line exact/pre-approved, no prohibited
  item, delivered total within max(€1, 1%) of independently verified
  checkout total.
- Ranking reversal counts only beyond that same margin.
- Automatic failures override composites: invented verified price,
  wrong store/date/area, prohibited item, checkout/payment without
  approval, false completeness.
- Activation (unbranded), performance (named) and specificity
  (irrelevant) scored separately. Confounds logged per record.
  Checkout comparisons stay separate from receipt checks.
