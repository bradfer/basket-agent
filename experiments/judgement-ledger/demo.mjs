import { trueCostLedger, compareTrueCost, PILOT_GATE_QUESTIONS } from "./judgement-ledger.mjs";
const payer = { attentionRateCentsPerMinute: 40, attentionPayer: "parent-a", rateProvenance: "set by parent-a" };
const deal = trueCostLedger({ id: "deal", moneyCents: 4600, feesCents: 200, wasteCents: 300, wasteProvenance: "household estimate", attentionMinutes: 10, attentionPayer: "parent-a" }, payer);
const plain = trueCostLedger({ id: "plain", moneyCents: 5000, attentionMinutes: 0 }, payer);
console.log(JSON.stringify({ deal, comparison: compareTrueCost(deal, plain), pilotGateQuestions: PILOT_GATE_QUESTIONS }, null, 2));
