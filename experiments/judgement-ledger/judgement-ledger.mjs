// Judgement ledger experiment (simulation/spec only, synthetic data).
// Implements Vamshi's Muse candidates 31 Dec 2026. Not core, no product claim.
// Simulation freeze: graduate only when a pilot failure names the need.

const cents = (n) => Math.round(Number(n) || 0);

// 1. True-cost ledger: components separate, never one number.
// Attention is priced only by the person who pays it, with provenance.
export function trueCostLedger(option, { attentionRateCentsPerMinute, attentionPayer, rateProvenance } = {}) {
  if (!option?.id) throw new Error("option.id required");
  const attentionMinutes = Number(option.attentionMinutes) || 0;
  if (attentionMinutes > 0) {
    if (!attentionPayer) throw new Error("attention must name its payer");
    if (option.attentionPayer && option.attentionPayer !== attentionPayer)
      throw new Error("attention priced by someone who does not pay it");
    if (!(attentionRateCentsPerMinute >= 0) || !rateProvenance)
      throw new Error("attention rate needs payer-set value and provenance");
  }
  const components = [
    { kind: "money", cents: cents(option.moneyCents), basis: "fact: quoted price" },
    { kind: "fees", cents: cents(option.feesCents), basis: "fact: quoted fees" },
    { kind: "waste", cents: cents(option.wasteCents), basis: "judgement: expected waste", provenance: option.wasteProvenance ?? "unstated" },
    { kind: "duplicate", cents: cents(option.duplicateCents), basis: "judgement: duplicate risk", provenance: option.duplicateProvenance ?? "unstated" },
    { kind: "substitutionLoss", cents: cents(option.substitutionLossCents), basis: "judgement: substitution loss", provenance: option.substitutionProvenance ?? "unstated" },
    {
      kind: "attention",
      minutes: attentionMinutes,
      payer: attentionPayer ?? null,
      rateCentsPerMinute: attentionRateCentsPerMinute ?? null,
      cents: attentionMinutes ? cents(attentionMinutes * attentionRateCentsPerMinute) : 0,
      basis: "judgement wearing currency: payer-priced attention",
      provenance: rateProvenance ?? null,
    },
  ];
  // Deliberately no total: a single true-cost number is a composite score.
  return { optionId: option.id, components, total: null, note: "components shown separately; no single true-cost number" };
}

const sum = (ledger, kinds) =>
  ledger.components.filter((c) => kinds.includes(c.kind)).reduce((a, c) => a + c.cents, 0);

// Compare two ledgers; report sensitivity: the attention rate at which verdict flips.
export function compareTrueCost(a, b) {
  const moneyA = sum(a, ["money", "fees"]), moneyB = sum(b, ["money", "fees"]);
  const otherA = sum(a, ["waste", "duplicate", "substitutionLoss"]), otherB = sum(b, ["waste", "duplicate", "substitutionLoss"]);
  const attA = a.components.find((c) => c.kind === "attention");
  const attB = b.components.find((c) => c.kind === "attention");
  const minuteDelta = attA.minutes - attB.minutes;
  const nonAttentionDelta = moneyA + otherA - (moneyB + otherB); // >0 means a dearer before attention
  let flipRateCentsPerMinute = null;
  if (minuteDelta !== 0) flipRateCentsPerMinute = Math.round((-nonAttentionDelta / minuteDelta) * 100) / 100;
  const cheaperInMoney = moneyA === moneyB ? "equal" : moneyA < moneyB ? a.optionId : b.optionId;
  const dearerInAttention = attA.minutes === attB.minutes ? "equal" : attA.minutes > attB.minutes ? a.optionId : b.optionId;
  const verdict =
    cheaperInMoney !== "equal" && dearerInAttention === cheaperInMoney
      ? "cheaper in money, dearer in attention, your call"
      : "components do not force a trade-off; household decides";
  return { cheaperInMoney, dearerInAttention, flipRateCentsPerMinute, verdict, resolvedSilently: false };
}

// 2. Freshness by fact type. Dietary/protected constraints never decay silently.
export const FRESHNESS_POLICY = {
  stock: { halfLifeDays: 3, staleAction: "ask-or-assume-with-proof-slip" },
  preference: { halfLifeDays: 30, staleAction: "ask", note: "preferences can change overnight; confirm on surprise" },
  dietary: { halfLifeDays: null, staleAction: "never-decay-silently", mustAskOnChange: true },
  protected: { halfLifeDays: null, staleAction: "never-decay-silently", mustAskOnChange: true },
};

export function freshnessDecision(fact, now = Date.now()) {
  const policy = FRESHNESS_POLICY[fact.type];
  if (!policy) throw new Error(`unknown fact type ${fact.type}`);
  if (policy.halfLifeDays === null)
    return { factId: fact.id, type: fact.type, action: "hold-until-human-changes", silentDecay: false };
  const ageDays = (now - fact.observedAt) / 86400000;
  const stale = ageDays > policy.halfLifeDays;
  return { factId: fact.id, type: fact.type, ageDays: Math.round(ageDays * 10) / 10, stale, action: stale ? policy.staleAction : "use", silentDecay: false };
}

// Proof slip shows when freshness was wrong, and who paid: asking vs assuming.
export function proofSlipFreshnessError({ factId, decision, outcome }) {
  const friction =
    decision === "assumed" && outcome === "wrong" ? "assuming caused duplicate-or-missing"
    : decision === "asked" && outcome === "was-fresh" ? "asking cost attention and trust"
    : "no freshness friction";
  return { factId, decision, outcome, friction, shownOnProofSlip: true };
}

// 3. Discovery omission check: what did discovery bring the household wished it hadn't?
export function discoveryOmissionCheck(suggestions, household = {}) {
  const stopped = new Set(household.stoppedBuying ?? []);
  const flagged = suggestions
    .filter((s) => stopped.has(s.item) || s.basis === "habit" || s.inferredNeed === false)
    .map((s) => ({
      item: s.item,
      reason: stopped.has(s.item) ? "household is leaving this behind" : "habit or treat, not established need",
      action: "ask-before-surfacing-again",
    }));
  return {
    flagged,
    omissionAuditQuestion: "What did discovery bring this week that you wished it hadn't?",
    askCadence: "occasional, household-set",
  };
}

// 4. Platform independence: Basket keeps its own approved/quoted/arrived record.
export function platformRecord({ approved, quoted, arrived }) {
  const key = (x) => x.item;
  const q = new Map(quoted.map((x) => [key(x), x])), ar = new Map(arrived.map((x) => [key(x), x]));
  const exceptions = [];
  // Duplicates/quantities: last-wins maps must not hide a substituted
  // or double delivery behind a later clean entry.
  for (const [label, rows] of [["quoted", quoted], ["arrived", arrived]]) {
    const counts = new Map();
    for (const r of rows) counts.set(r.item, (counts.get(r.item) ?? 0) + 1);
    for (const [item, n] of counts)
      if (n > 1) exceptions.push({ item, kind: `duplicate-${label}-entries`, count: n });
    for (const r of rows)
      if (r.substituted) exceptions.push({ item: r.item, kind: `${label}-substituted-entry` });
  }
  for (const a of approved) {
    const got = ar.get(a.item);
    if (got && a.qty !== undefined && got.qty !== undefined && got.qty !== a.qty)
      exceptions.push({ item: a.item, kind: "arrived-qty-differs-from-approved", approvedQty: a.qty, arrivedQty: got.qty });
  }
  for (const a of approved) {
    const quote = q.get(a.item), got = ar.get(a.item);
    if (!quote) exceptions.push({ item: a.item, kind: "approved-not-quoted" });
    else if (quote.cents !== a.cents) exceptions.push({ item: a.item, kind: "quoted-differs-from-approved", approvedCents: a.cents, quotedCents: quote.cents });
    if (!got) exceptions.push({ item: a.item, kind: "approved-not-arrived" });
    else if (got.item !== a.item || got.substituted) exceptions.push({ item: a.item, kind: "arrived-substituted", arrivedItem: got.item });
    if (got && got.cents !== undefined && got.cents !== a.cents)
      exceptions.push({ item: a.item, kind: "arrived-price-differs-from-approved", approvedCents: a.cents, arrivedCents: got.cents });
  }
  for (const got of arrived)
    if (!approved.some((a) => a.item === got.item)) exceptions.push({ item: got.item, kind: "arrived-not-approved" });
  return { source: "basket-own-record", trustsPlatformReceipt: false, exceptions, clean: exceptions.length === 0 };
}

export function platformPolicyChange(previous, next) {
  const changed = ["substitution", "ranking", "sponsoredPlacement", "fees", "receiptContents"]
    .filter((k) => JSON.stringify(previous?.[k]) !== JSON.stringify(next?.[k]));
  return {
    changed,
    requiresReapproval: changed.length > 0,
    reason: changed.length ? "changed platform policy is a context change, like a changed store" : "no policy change",
  };
}

export function portableMemoryExport(household) {
  return {
    format: "basket-household-memory/v1-experiment",
    tolerances: household.tolerances ?? {},
    weights: household.weights ?? {},
    history: household.history ?? [],
    leavingPlatformKeepsMemory: true,
  };
}

export function routeElsewhere({ alternatives = [] } = {}) {
  return alternatives.length
    ? { canSayNo: true, routeTo: alternatives[0], plainNoAlternative: false }
    : { canSayNo: true, routeTo: null, plainNoAlternative: true, say: "no alternative exists" };
}

// 5. Pilot gate questions, written before the pilot starts.
export const PILOT_GATE_QUESTIONS = [
  "Whose five households, and how were they recruited?",
  "Who carries the work in each household, measured by individual?",
  "Who dropped out, when, and why?",
  "What result would mean archive rather than extend?",
  "Did any protected choice get taken unasked? (zero tolerance)",
  "Did duplicates go up, or mental load fail to improve by week 4?",
  "What did discovery bring that households wished it hadn't?",
  "Which simulation, if any, did a real pilot failure name as needed?",
];
export const PILOT_ARCHIVE_CRITERIA = [
  "fewer than 3 of 5 households still using by week 4",
  "any protected choice taken unasked",
  "duplicates up or mental load not improved",
  "work concentrates on one person more than before",
];
