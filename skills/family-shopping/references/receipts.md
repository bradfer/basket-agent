# Final receipt pilot · Ireland

Use a trusted local host. No credentials, inbox connection, OCR, online ordering or payment are involved. The four MCP tools do not accept receipts. Keep raw and normalized data outside this repository. Treat even aggregate spending reports as private.

## One receipt, no other feeds needed

After the README install, run `./node_modules/.bin/basket-compare --receipt < /private/shop.tsv`. This reports the paid amount and checks the arithmetic. No comparison is produced. The normalized TSV format is manual or adapter-produced, not a retailer's email layout.

Use one tab between fields, no header row, and UTC timestamps including milliseconds. Fictional example:

```text
final-v1	sample	dunnes-ie	2026-01-08T13:00:00.000Z	EUR	delivery	zone-1	home-1
item	product-a	2L	2	470
item	product-b	800g	2	270
paid	300	100	940
```

- First row is final-v1, mode (sample or actual), store code, final payment time, EUR, method (delivery or collection), opaque delivery zone and opaque household key. Never use an address or a person's name.
- Each item contains the retailer product key, pack, positive integer quantity and the **whole line total** in cents after line discounts. Only combine exact repeats of a verified identical pack. Use 1–200 distinct keys. Never invent a key from an ambiguous receipt description.
- Last row is paid, mandatory fees, remaining order-level discount and actual paid total, all in cents. Record each discount once. Use the final settled basket after substitutions. Reject returns, unresolved deposits, unsupported variable weights or partial orders. Retailer confirmations, voucher balances and card authorisations alone are insufficient.
- The parser checks format and arithmetic, not provenance or completeness. The host must verify the evidence and ensure every receipt line is included.

## With fresh quotes

Run `basket-compare --demo` or pipe `basket-compare --sample-input | basket-compare --stdin` using the installed bin directory. The synthetic generator creates a receipt and a fresh batch. Never relabel examples as actual evidence.

A local adapter passes a JSON object with receipt (TSV string) and batch (see [Ireland import](ireland.md)). Use actual with simulation=false on batch and feeds only for verified evidence. Set feed.evidence to checkout only for independently captured final-price quotes with all charges and verified stock. Leave guide prices unqualified. The host maps each native product to the same exact canonical SKU across retailers, verifies pack and attributes, and binds all feeds to the same requested slot and current policy. Historical and current delivery dates can differ. Claims are only valid for the supplied store, slot and discount eligibility.

- historicalDifference = prior payment minus selected current quote. Changes in time, fees and discounts all affect it.
- switchingEstimate = current quote at prior store minus selected current quote. Requires a current eligible quote at the original store plus a competitor. Zero can mean the shopping policy retained the usual store. Negative historical differences are increases. Never treat null as zero.
- realisedSavings is always null. A price comparison cannot establish that the household would have paid the alternative. No purchase is authorised.
- Outputs include per-store decision codes, check time, expiry and a cost breakdown. Save the report privately with a host-generated run ID, adapter version and product mapping revision. Standard output is never a shared activity log. Exit 0 means a report, 2 means rejected input and 3 means comparison withheld.

## Product evidence

The [candidate list](../../../examples/catalogue-candidates.json) uses public page references for Heinz ketchup 460 g. These are leads only. Verify the barcode or manufacturer variant, packaging, label and retailer key at the relevant store before making an independent mapping. Record the reviewer, date and source privately. A public listing does not establish licence to ingest a retailer feed, availability, pricing or an exact equivalent.
