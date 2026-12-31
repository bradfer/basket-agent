import test from "node:test";
import assert from "node:assert/strict";
import {
  trueCostLedger, compareTrueCost, freshnessDecision, proofSlipFreshnessError,
  discoveryOmissionCheck, platformRecord, platformPolicyChange,
  portableMemoryExport, routeElsewhere, PILOT_GATE_QUESTIONS, PILOT_ARCHIVE_CRITERIA,
} from "./judgement-ledger.mjs";

const payer = { attentionRateCentsPerMinute: 40, attentionPayer: "parent-a", rateProvenance: "set by parent-a 2026-12-31" };

test("true cost: components separate, no single number", () => {
  const l = trueCostLedger({ id: "deal", moneyCents: 5000, feesCents: 200, wasteCents: 300, attentionMinutes: 10, attentionPayer: "parent-a" }, payer);
  assert.equal(l.total, null);
  assert.equal(l.components.find((c) => c.kind === "attention").cents, 400);
  assert.match(l.components.find((c) => c.kind === "waste").basis, /judgement/);
});
test("attention priced by non-payer is refused", () => {
  assert.throws(() => trueCostLedger({ id: "x", moneyCents: 1, attentionMinutes: 5, attentionPayer: "parent-b" }, payer), /does not pay/);
});
test("attention without provenance is refused", () => {
  assert.throws(() => trueCostLedger({ id: "x", moneyCents: 1, attentionMinutes: 5 }, { attentionPayer: "parent-a" }), /provenance/);
});
test("cheaper in money, dearer in attention, your call + flip rate", () => {
  const deal = trueCostLedger({ id: "deal", moneyCents: 4600, attentionMinutes: 10, attentionPayer: "parent-a" }, payer);
  const plain = trueCostLedger({ id: "plain", moneyCents: 5000, attentionMinutes: 0 }, payer);
  const c = compareTrueCost(deal, plain);
  assert.equal(c.verdict, "cheaper in money, dearer in attention, your call");
  assert.equal(c.flipRateCentsPerMinute, 40); // 400c saving / 10 min
  assert.equal(c.resolvedSilently, false);
});
test("dietary facts never decay silently", () => {
  const d = freshnessDecision({ id: "nut", type: "dietary", observedAt: 0 }, Date.now());
  assert.equal(d.silentDecay, false);
  assert.equal(d.action, "hold-until-human-changes");
});
test("stock facts go stale; preferences ask", () => {
  const now = 100 * 86400000;
  assert.equal(freshnessDecision({ id: "milk", type: "stock", observedAt: 90 * 86400000 }, now).stale, true);
  assert.equal(freshnessDecision({ id: "tea", type: "preference", observedAt: 0 }, now).action, "ask");
});
test("proof slip shows freshness friction both ways", () => {
  assert.match(proofSlipFreshnessError({ factId: "milk", decision: "assumed", outcome: "wrong" }).friction, /assuming/);
  assert.match(proofSlipFreshnessError({ factId: "milk", decision: "asked", outcome: "was-fresh" }).friction, /asking cost/);
});
test("discovery omission flags stopped items and habits", () => {
  const r = discoveryOmissionCheck(
    [{ item: "cola", basis: "pattern" }, { item: "olive oil", basis: "pattern" }, { item: "crisps", basis: "habit" }],
    { stoppedBuying: ["cola"] },
  );
  assert.deepEqual(r.flagged.map((f) => f.item), ["cola", "crisps"]);
  assert.match(r.omissionAuditQuestion, /wished it hadn't/);
});
test("own record catches quoted/arrived divergence without platform receipt", () => {
  const r = platformRecord({
    approved: [{ item: "milk", cents: 150 }, { item: "eggs", cents: 300 }],
    quoted: [{ item: "milk", cents: 170 }, { item: "eggs", cents: 300 }],
    arrived: [{ item: "milk", cents: 170 }, { item: "chocolate", cents: 200 }],
  });
  assert.equal(r.trustsPlatformReceipt, false);
  assert.ok(r.exceptions.some((e) => e.kind === "quoted-differs-from-approved"));
  assert.ok(r.exceptions.some((e) => e.kind === "approved-not-arrived"));
  assert.ok(r.exceptions.some((e) => e.kind === "arrived-not-approved"));
  const over = platformRecord({
    approved: [{ item: "milk", cents: 150 }],
    quoted: [{ item: "milk", cents: 150 }],
    arrived: [{ item: "milk", cents: 250 }],
  });
  assert.equal(over.clean, false);
  assert.ok(over.exceptions.some((e) => e.kind === "arrived-price-differs-from-approved"));
});
test("platform policy change requires re-approval", () => {
  assert.equal(platformPolicyChange({ substitution: "ask" }, { substitution: "auto" }).requiresReapproval, true);
  assert.equal(platformPolicyChange({ substitution: "ask" }, { substitution: "ask" }).requiresReapproval, false);
});
test("portable memory and plain no-alternative", () => {
  assert.equal(portableMemoryExport({ tolerances: { a: 1 } }).leavingPlatformKeepsMemory, true);
  assert.equal(routeElsewhere({ alternatives: [] }).say, "no alternative exists");
  assert.equal(routeElsewhere({ alternatives: ["shop-b"] }).routeTo, "shop-b");
});
test("pilot gate questions and archive criteria prewritten", () => {
  assert.ok(PILOT_GATE_QUESTIONS.some((q) => /archive rather than extend/.test(q)));
  assert.ok(PILOT_ARCHIVE_CRITERIA.some((q) => /protected choice/.test(q)));
});
