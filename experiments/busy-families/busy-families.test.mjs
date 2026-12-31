import assert from "node:assert/strict";
import { describe, test } from "node:test";

import {
  BASKET_BUSY_FAMILIES_LIMITS,
  HOUSEHOLD_PACK_TEMPLATE,
  createHouseholdPack,
  dealSenseTrueCost,
  freshnessGroupedPrompts,
  householdPackDelete,
  householdPackExport,
  pilotReport,
  sixtySecondCheck,
} from "./busy-families.mjs";

// ---------------------------------------------------------------------------
// sixtySecondCheck
// ---------------------------------------------------------------------------

describe("sixtySecondCheck", () => {
  test("excludes duplicates and holds, leaving the clean need", () => {
    const result = sixtySecondCheck({
      have: ["Eggs", "rice"],
      need: ["egg", "milk", "Rice", "bread"],
      holds: ["bread"],
      useFirst: [],
    });

    assert.deepEqual(result.cleanNeed, ["milk"]);
    assert.deepEqual(
      result.duplicates.map((d) => d.name).sort(),
      ["Rice", "egg"],
    );
    assert.deepEqual(
      result.holdsExcluded.map((h) => h.name),
      ["bread"],
    );
    assert.equal(result.complete, true);
    assert.deepEqual(result.unknown, []);
    assert.equal(result.summary.cleanNeedCount, 1);
  });

  test("a hold beats a duplicate when an item is in both lists", () => {
    const result = sixtySecondCheck({
      have: ["coffee"],
      need: ["coffee"],
      holds: ["Coffee"],
      useFirst: [],
    });
    assert.equal(result.holdsExcluded.length, 1);
    assert.equal(result.duplicates.length, 0);
    assert.deepEqual(result.cleanNeed, []);
  });

  test("use-first items are excluded from the clean need and prompted", () => {
    const result = sixtySecondCheck({
      have: [],
      need: ["yoghurt", "milk"],
      holds: [],
      useFirst: ["Yoghurt"],
    });
    assert.deepEqual(result.cleanNeed, ["milk"]);
    assert.equal(result.useFirstExcluded.length, 1);
    assert.equal(result.useFirstPrompts[0].alsoInNeed, true);
    assert.match(result.useFirstPrompts[0].prompt, /Use Yoghurt first/);
  });

  test("object items match by name/label/id, case-insensitively", () => {
    const result = sixtySecondCheck({
      have: [{ name: "Tomatoes" }],
      need: [{ label: "tomato" }, { id: "pasta" }],
      holds: [],
      useFirst: [],
    });
    assert.equal(result.duplicates.length, 1);
    assert.deepEqual(result.cleanNeed, [{ id: "pasta" }]);
  });

  test("repeated need entries are reported once, not bought twice", () => {
    const result = sixtySecondCheck({
      have: [],
      need: ["milk", "Milk", "milks"],
      holds: [],
      useFirst: [],
    });
    assert.deepEqual(result.cleanNeed, ["milk"]);
    assert.equal(result.repeatedInNeed.length, 2);
  });

  test("unsupplied lists are unknown, never assumed empty", () => {
    const result = sixtySecondCheck({ need: ["milk"] });
    assert.equal(result.complete, false);
    assert.deepEqual(result.unknown.sort(), ["have", "holds", "useFirst"]);
    // The item is provisionally clean, but the check says it is incomplete.
    assert.deepEqual(result.cleanNeed, ["milk"]);
  });

  test("a clean list never authorises a purchase", () => {
    const result = sixtySecondCheck({ have: [], need: ["milk"], holds: [], useFirst: [] });
    assert.equal(result.authorised, false);
    assert.equal(result.silenceAuthorises, false);
    assert.equal(result.nextStep, "household-confirmation-required");
  });

  test("rejects non-array lists and nameless items", () => {
    assert.throws(() => sixtySecondCheck({ need: "milk" }), TypeError);
    assert.throws(
      () => sixtySecondCheck({ have: [], need: [42], holds: [], useFirst: [] }),
      TypeError,
    );
    assert.throws(() => sixtySecondCheck(null), TypeError);
  });
});

// ---------------------------------------------------------------------------
// dealSenseTrueCost
// ---------------------------------------------------------------------------

const FULL_COST = {
  basketTotalCents: 4000,
  deliveryFeeCents: 399,
  serviceFeeCents: 100,
  otherFeesCents: 0,
  expectedWasteCents: 250,
  duplicateCostCents: 180,
  attentionMinutes: 20,
  attentionValueCentsPerMinute: 25,
};

describe("dealSenseTrueCost", () => {
  test("sums supplied totals, fees, waste, duplicates and attention", () => {
    const result = dealSenseTrueCost(FULL_COST);
    // 4000 + 399 + 100 + 0 + 250 + 180 + (20 * 25 = 500)
    assert.equal(result.trueCostCents, 5429);
    assert.equal(result.knownCostCents, 5429);
    assert.equal(result.complete, true);
    assert.deepEqual(result.unknownComponents, []);
    assert.equal(result.attention.costCents, 500);
  });

  test("missing components stay unknown; total is null, not understated", () => {
    const result = dealSenseTrueCost({ basketTotalCents: 4000, deliveryFeeCents: 399 });
    assert.equal(result.trueCostCents, null);
    assert.equal(result.knownCostCents, 4399);
    assert.equal(result.complete, false);
    assert.ok(result.unknownComponents.includes("expectedWasteCents"));
    assert.ok(result.unknownComponents.includes("attentionCostCents"));
  });

  test("attention needs both minutes and a household rate", () => {
    const minutesOnly = dealSenseTrueCost({ ...FULL_COST, attentionValueCentsPerMinute: undefined });
    assert.equal(minutesOnly.attention.costCents, null);
    assert.equal(minutesOnly.trueCostCents, null);

    const rateOnly = dealSenseTrueCost({ ...FULL_COST, attentionMinutes: undefined });
    assert.equal(rateOnly.attention.costCents, null);
  });

  test("money must be integer cents — fractional or negative is rejected", () => {
    assert.throws(() => dealSenseTrueCost({ basketTotalCents: 40.5 }), TypeError);
    assert.throws(() => dealSenseTrueCost({ deliveryFeeCents: -1 }), TypeError);
    assert.throws(
      () => dealSenseTrueCost({ paddingItems: [{ name: "gum", priceCents: 0.99 }] }),
      TypeError,
    );
  });

  test("refuses padding with items marked not needed", () => {
    const result = dealSenseTrueCost({
      ...FULL_COST,
      freeDeliveryThresholdCents: 5000,
      paddingItems: [{ name: "candle", priceCents: 1200, needed: false }],
    });
    assert.equal(result.threshold.gapCents, 1000);
    assert.equal(result.threshold.paddingRefused, true);
    assert.equal(result.recommendation, "refuse-padding");
    assert.match(result.threshold.paddingRefusalReasons[0], /not needed/);
  });

  test("refuses padding when needed is missing — silence never authorises", () => {
    const result = dealSenseTrueCost({
      ...FULL_COST,
      freeDeliveryThresholdCents: 5000,
      paddingItems: [{ name: "candle", priceCents: 1200 }],
    });
    assert.equal(result.threshold.paddingRefused, true);
    assert.match(result.threshold.paddingRefusalReasons[0], /silence never authorises/);
  });

  test("genuinely needed items reaching the threshold are only a suggestion", () => {
    const result = dealSenseTrueCost({
      ...FULL_COST,
      freeDeliveryThresholdCents: 5000,
      paddingItems: [{ name: "nappies", priceCents: 1500, needed: true }],
    });
    assert.equal(result.threshold.paddingRefused, false);
    assert.equal(result.threshold.paddingTotalCents, 1500);
    assert.equal(result.recommendation, "needed-items-reach-threshold-household-to-confirm");
    assert.equal(result.authorised, false);
  });

  test("needed items that do not reach the threshold say so", () => {
    const result = dealSenseTrueCost({
      ...FULL_COST,
      freeDeliveryThresholdCents: 5000,
      paddingItems: [{ name: "soap", priceCents: 200, needed: true }],
    });
    assert.equal(result.recommendation, "needed-items-do-not-reach-threshold");
  });

  test("no padding proposed and a gap exists: do not pad", () => {
    const result = dealSenseTrueCost({ ...FULL_COST, freeDeliveryThresholdCents: 5000 });
    assert.equal(result.recommendation, "do-not-pad-to-threshold");
    assert.equal(result.threshold.paddingTotalCents, null);
  });

  test("threshold already met, and unknown threshold, are distinct", () => {
    assert.equal(
      dealSenseTrueCost({ ...FULL_COST, freeDeliveryThresholdCents: 3000 }).recommendation,
      "threshold-already-met",
    );
    const unknown = dealSenseTrueCost(FULL_COST);
    assert.equal(unknown.threshold.gapCents, null);
    assert.equal(unknown.recommendation, "insufficient-information");
  });

  test("aliases work and prices are household-supplied, never live", () => {
    const result = dealSenseTrueCost({
      subtotalCents: 1000,
      wasteCents: 50,
      duplicatesCents: 25,
    });
    assert.equal(result.components.basketTotalCents, 1000);
    assert.equal(result.components.expectedWasteCents, 50);
    assert.equal(result.components.duplicateCostCents, 25);
    assert.equal(result.priceSource, "household-supplied");
    assert.equal(result.limits.livePriceClaim, false);
    assert.equal(result.limits.payment, "none");
  });
});

// ---------------------------------------------------------------------------
// freshnessGroupedPrompts
// ---------------------------------------------------------------------------

describe("freshnessGroupedPrompts", () => {
  const NOW = "2026-12-30T12:00:00Z";

  test("classifies fresh, stale and unknown facts by date and decay", () => {
    const result = freshnessGroupedPrompts({
      now: NOW,
      facts: [
        { label: "milk preference", group: "food", confirmedAt: "2026-12-28", decayDays: 14 },
        { label: "nappy size", group: "baby", confirmedAt: "2026-11-01", decayDays: 30 },
        { label: "school run day", group: "routine" },
      ],
    });
    assert.equal(result.summary.freshCount, 1);
    assert.equal(result.summary.staleCount, 1);
    assert.equal(result.summary.unknownCount, 1);

    const baby = result.groups.find((g) => g.group === "baby");
    assert.equal(baby.facts[0].status, "stale");
    assert.ok(baby.facts[0].freshnessScore >= 0 && baby.facts[0].freshnessScore < 1);
  });

  test("stale and unknown facts are grouped into one prompt per group", () => {
    const result = freshnessGroupedPrompts({
      now: NOW,
      facts: [
        { label: "nappy size", group: "baby", confirmedAt: "2026-11-01", decayDays: 30 },
        { label: "formula brand", group: "baby", confirmedAt: "2026-10-01", decayDays: 30 },
        { label: "milk preference", group: "food", confirmedAt: "2026-12-29", decayDays: 14 },
      ],
    });
    assert.equal(result.summary.groupCount, 2);
    assert.equal(result.summary.promptCount, 1); // food is fresh: no prompt
    assert.match(result.prompts[0], /baby check, all together/);
    assert.match(result.prompts[0], /nappy size \(stale\)/);
    assert.match(result.prompts[0], /formula brand \(stale\)/);
  });

  test("undated facts are unknown, never assumed current", () => {
    const result = freshnessGroupedPrompts({
      now: NOW,
      facts: [{ label: "dog food brand", group: "pet", decayDays: 60 }],
    });
    const fact = result.groups[0].facts[0];
    assert.equal(fact.status, "unknown");
    assert.equal(fact.ageDays, null);
    assert.equal(fact.freshnessScore, null);
    assert.match(result.prompts[0], /dog food brand \(unknown\)/);
  });

  test("a dated fact with no decay window is unknown unless a default is given", () => {
    const noDecay = freshnessGroupedPrompts({
      now: NOW,
      facts: [{ label: "coffee beans", confirmedAt: "2026-12-01" }],
    });
    assert.equal(noDecay.groups[0].facts[0].status, "unknown");

    const withDefault = freshnessGroupedPrompts({
      now: NOW,
      defaultDecayDays: 7,
      facts: [{ label: "coffee beans", confirmedAt: "2026-12-01" }],
    });
    assert.equal(withDefault.groups[0].facts[0].status, "stale");
  });

  test("future or invalid confirmed dates need checking, not trusting", () => {
    const result = freshnessGroupedPrompts({
      now: NOW,
      facts: [
        { label: "future fact", confirmedAt: "2027-06-01", decayDays: 30 },
        { label: "broken fact", confirmedAt: "not-a-date", decayDays: 30 },
      ],
    });
    assert.equal(result.summary.unknownCount, 2);
    assert.equal(result.summary.freshCount, 0);
  });

  test("boundary: exactly at the decay limit is still fresh", () => {
    const result = freshnessGroupedPrompts({
      now: "2026-12-30T00:00:00Z",
      facts: [{ label: "eggs in fridge", confirmedAt: "2026-12-23T00:00:00Z", decayDays: 7 }],
    });
    assert.equal(result.groups[0].facts[0].status, "fresh");
    assert.equal(result.prompts.length, 0);
  });

  test("accepts a bare facts array; silence never refreshes a fact", () => {
    const result = freshnessGroupedPrompts([
      { label: "anything", confirmedAt: "2020-01-01", decayDays: 1 },
    ]);
    assert.equal(result.groups[0].facts[0].status, "stale");
    assert.equal(result.silenceAuthorises, false);
    assert.equal(result.authorised, false);
  });

  test("rejects malformed input", () => {
    assert.throws(() => freshnessGroupedPrompts({ facts: "nope" }), TypeError);
    assert.throws(
      () => freshnessGroupedPrompts({ now: "not-a-date", facts: [] }),
      TypeError,
    );
    assert.throws(
      () => freshnessGroupedPrompts({ facts: [{ confirmedAt: "2026-01-01" }] }),
      TypeError,
    );
  });
});

// ---------------------------------------------------------------------------
// Household Pack: template, export, delete
// ---------------------------------------------------------------------------

describe("household pack template", () => {
  test("template is a complete empty pack at generation 0", () => {
    assert.equal(HOUSEHOLD_PACK_TEMPLATE.schema, "basket.household-pack");
    assert.equal(HOUSEHOLD_PACK_TEMPLATE.generation, 0);
    assert.deepEqual(HOUSEHOLD_PACK_TEMPLATE.have, []);
    assert.deepEqual(HOUSEHOLD_PACK_TEMPLATE.need, []);
    assert.deepEqual(HOUSEHOLD_PACK_TEMPLATE.holds, []);
    assert.deepEqual(HOUSEHOLD_PACK_TEMPLATE.protectedItems, []);
  });

  test("createHouseholdPack clones the template and applies overrides", () => {
    const pack = createHouseholdPack({ need: ["milk"], generation: 3 });
    assert.deepEqual(pack.need, ["milk"]);
    assert.equal(pack.generation, 3);
    assert.deepEqual(pack.have, []);
    pack.need.push("bread");
    assert.deepEqual(HOUSEHOLD_PACK_TEMPLATE.need, []); // template untouched
  });

  test("createHouseholdPack validates shape", () => {
    assert.throws(() => createHouseholdPack({ generation: -1 }), TypeError);
    assert.throws(() => createHouseholdPack({ have: "eggs" }), TypeError);
  });
});

describe("householdPackExport", () => {
  const pack = () => createHouseholdPack({ need: ["milk"], generation: 2 });

  test("exports JSON with explicit consent", () => {
    const result = householdPackExport({ pack: pack(), consent: { export: true } });
    assert.equal(result.ok, true);
    assert.equal(result.refused, false);
    assert.equal(result.generation, 2);
    const parsed = JSON.parse(result.json);
    assert.deepEqual(parsed.need, ["milk"]);
    assert.equal(parsed.schema, "basket.household-pack");
    assert.deepEqual(parsed.holds, []); // completed from the template
  });

  test("accepts positional (pack, consent) and consent === true", () => {
    assert.equal(householdPackExport(pack(), true).ok, true);
  });

  test("silence never authorises export", () => {
    for (const consent of [undefined, null, false, {}, { export: false }, "yes", 1]) {
      const result = householdPackExport({ pack: pack(), consent });
      assert.equal(result.ok, false, `consent ${JSON.stringify(consent)} must refuse`);
      assert.equal(result.refused, true);
      assert.equal(result.json, null);
      assert.equal(result.pack, null);
    }
  });

  test("delete consent does not double as export consent", () => {
    assert.equal(householdPackExport({ pack: pack(), consent: { delete: true } }).ok, false);
  });

  test("exportedAt is caller-supplied or null — never invented", () => {
    assert.equal(
      householdPackExport({ pack: pack(), consent: true }).exportedAt,
      null,
    );
    assert.equal(
      householdPackExport({
        pack: pack(),
        consent: true,
        exportedAt: "2026-12-30T12:00:00Z",
      }).exportedAt,
      "2026-12-30T12:00:00Z",
    );
  });
});

describe("householdPackDelete", () => {
  test("delete returns the empty template with generation incremented", () => {
    const pack = createHouseholdPack({
      need: ["milk"],
      have: ["eggs"],
      protectedItems: ["household-stated item"],
      generation: 4,
    });
    const result = householdPackDelete({ pack, consent: { delete: true } });
    assert.equal(result.ok, true);
    assert.equal(result.deleted, true);
    assert.equal(result.generation, 5);
    assert.deepEqual(result.pack.need, []);
    assert.deepEqual(result.pack.have, []);
    assert.deepEqual(result.pack.protectedItems, []);
    assert.equal(result.pack.schema, "basket.household-pack");
    // The original object is not mutated by the delete.
    assert.deepEqual(pack.need, ["milk"]);
  });

  test("deleting with no pack starts from generation 0", () => {
    const result = householdPackDelete({ consent: true });
    assert.equal(result.ok, true);
    assert.equal(result.generation, 1);
  });

  test("silence never authorises delete; pack returned unchanged", () => {
    const pack = createHouseholdPack({ need: ["milk"], generation: 4 });
    for (const consent of [undefined, null, false, {}, { export: true }, "yes"]) {
      const result = householdPackDelete({ pack, consent });
      assert.equal(result.ok, false, `consent ${JSON.stringify(consent)} must refuse`);
      assert.equal(result.deleted, false);
      assert.deepEqual(result.pack.need, ["milk"]);
      assert.equal(result.generation, 4);
    }
  });

  test("rejects a pack with a non-integer generation", () => {
    assert.throws(
      () => householdPackDelete({ pack: { generation: 1.5 }, consent: true }),
      TypeError,
    );
  });
});

// ---------------------------------------------------------------------------
// pilotReport
// ---------------------------------------------------------------------------

describe("pilotReport", () => {
  const goodSessions = [
    {
      mentalLoadBefore: 8,
      mentalLoadAfter: 4,
      minutesBefore: 60,
      minutesAfter: 30,
      duplicatesBefore: 4,
      duplicatesAfter: 1,
      asksBefore: 10,
      asksAfter: 4,
      carriedBy: "Alex",
      protectedBreaches: 0,
    },
    {
      mentalLoadBefore: 6,
      mentalLoadAfter: 3,
      minutesBefore: 40,
      minutesAfter: 25,
      duplicatesBefore: 2,
      duplicatesAfter: 0,
      asksBefore: 6,
      asksAfter: 3,
      carriedBy: "Sam",
      protectedBreaches: 0,
    },
  ];

  test("scores household-first measures and passes with zero breaches", () => {
    const result = pilotReport({ sessions: goodSessions });
    assert.equal(result.householdFirst, true);
    assert.equal(result.spendScored, false);
    assert.equal(result.protectedBreaches, 0);
    assert.equal(result.protectedBreachesZero, true);
    assert.equal(result.verdict, "promising");
    assert.equal(result.pass, true);
    assert.ok(result.score > 60 && result.score <= 100);

    assert.equal(result.measures.mentalLoad.before, 14);
    assert.equal(result.measures.mentalLoad.after, 7);
    assert.equal(result.measures.minutes.improvement, 45);
    assert.equal(result.measures.duplicates.after, 1);
    assert.equal(result.measures.asks.improvementPct, 0.5625);
    assert.deepEqual(result.unknown, []);
  });

  test("reports who carried the work, with shares", () => {
    const result = pilotReport({ sessions: goodSessions });
    assert.deepEqual(result.whoCarried.counts, { Alex: 1, Sam: 1 });
    assert.equal(result.whoCarried.shares.Alex, 0.5);
    assert.equal(result.whoCarried.loadConcentrated, false);
    assert.equal(result.whoCarried.unknownSessions, 0);
  });

  test("one person carrying everything is flagged, not hidden", () => {
    const sessions = goodSessions.map((s) => ({ ...s, carriedBy: "Alex" }));
    const result = pilotReport({ sessions });
    assert.equal(result.whoCarried.loadConcentrated, true);
    assert.equal(result.verdict, "promising-but-load-concentrated");
  });

  test("any protected breach fails the pilot regardless of score", () => {
    const sessions = goodSessions.map((s, i) =>
      i === 0 ? { ...s, protectedBreaches: 1 } : s,
    );
    const result = pilotReport({ sessions });
    assert.equal(result.protectedBreaches, 1);
    assert.equal(result.protectedBreachesZero, false);
    assert.equal(result.verdict, "fail-protected-breach");
    assert.equal(result.pass, false);
    assert.ok(result.score > 60); // score computed, but the gate overrides it
  });

  test("unknown breaches are inconclusive — unknown is not zero", () => {
    const sessions = goodSessions.map(({ protectedBreaches, ...rest }) => rest);
    const result = pilotReport({ sessions });
    assert.equal(result.protectedBreaches, null);
    assert.equal(result.protectedBreachesZero, null);
    assert.equal(result.verdict, "inconclusive-unknown-protected-breaches");
    assert.equal(result.pass, null);
    assert.ok(result.unknown.includes("protectedBreaches"));
  });

  test("aggregate protectedBreaches is used when sessions lack their own", () => {
    const sessions = goodSessions.map(({ protectedBreaches, ...rest }) => rest);
    const result = pilotReport({ sessions, protectedBreaches: 0 });
    assert.equal(result.protectedBreaches, 0);
    assert.equal(result.verdict, "promising");
  });

  test("missing measures stay unknown and are not scored as improvement", () => {
    const result = pilotReport({
      sessions: [
        {
          minutesBefore: 60,
          minutesAfter: 30,
          carriedBy: "Alex",
          protectedBreaches: 0,
        },
      ],
    });
    assert.equal(result.measures.mentalLoad.known, false);
    assert.equal(result.measures.mentalLoad.before, null);
    assert.ok(result.unknown.includes("mentalLoad"));
    assert.ok(result.unknown.includes("duplicates"));
    assert.ok(result.unknown.includes("asks"));
    // Only minutes known, halved: 50 + 50 * 0.5 = 75.
    assert.equal(result.score, 75);
  });

  test("no change scores 50 (mixed); getting worse scores below 50", () => {
    const flat = pilotReport({
      sessions: [
        {
          mentalLoadBefore: 5,
          mentalLoadAfter: 5,
          minutesBefore: 30,
          minutesAfter: 30,
          duplicatesBefore: 2,
          duplicatesAfter: 2,
          asksBefore: 4,
          asksAfter: 4,
          protectedBreaches: 0,
        },
      ],
    });
    assert.equal(flat.score, 50);
    assert.equal(flat.verdict, "mixed");
    assert.equal(flat.pass, false);

    const worse = pilotReport({
      sessions: [
        {
          mentalLoadBefore: 4,
          mentalLoadAfter: 8,
          minutesBefore: 30,
          minutesAfter: 60,
          duplicatesBefore: 1,
          duplicatesAfter: 3,
          asksBefore: 2,
          asksAfter: 6,
          protectedBreaches: 0,
        },
      ],
    });
    assert.ok(worse.score < 50);
    assert.equal(worse.verdict, "not-helping");
  });

  test("accepts a single aggregate object and {before, after} pairs", () => {
    const result = pilotReport({
      mentalLoad: { before: 10, after: 5 },
      minutes: { before: 90, after: 45 },
      duplicates: { before: 6, after: 0 },
      asks: { before: 12, after: 6 },
      carriedBy: "Alex",
      protectedBreaches: 0,
    });
    assert.equal(result.sessionCount, 1);
    assert.equal(result.verdict, "promising");
    assert.equal(result.measures.duplicates.improvementPct, 1);
  });

  test("no known measures is inconclusive, with a null score", () => {
    const result = pilotReport({ sessions: [{ protectedBreaches: 0 }] });
    assert.equal(result.score, null);
    assert.equal(result.verdict, "inconclusive-no-known-measures");
    assert.equal(result.pass, null);
    assert.ok(result.unknown.includes("whoCarried"));
  });

  test("partially unknown breach counts stay inconclusive", () => {
    const s = { minutesBefore: 10, minutesAfter: 0, carriedBy: "Alex" };
    const result = pilotReport({ sessions: [{ ...s, protectedBreaches: 0 }, s] });
    assert.equal(result.pass, null);
    assert.equal(result.verdict, "inconclusive-unknown-protected-breaches");
  });

  test("zero-baseline regressions count in pilot score", () => {
    const result = pilotReport({
      minutes: { before: 10, after: 0 },
      mentalLoad: { before: 0, after: 100 },
      duplicates: { before: 0, after: 100 },
      asks: { before: 0, after: 100 },
      carriedBy: "Alex",
      protectedBreaches: 0,
    });
    assert.ok(result.score < 50);
    assert.equal(result.pass, false);
  });

  test("rejects negative or fractional breach counts and measures", () => {
    assert.throws(
      () => pilotReport({ sessions: [{ protectedBreaches: 0.5 }] }),
      TypeError,
    );
    assert.throws(
      () => pilotReport({ sessions: [{ minutesBefore: -5, minutesAfter: 1 }] }),
      TypeError,
    );
  });
});

// ---------------------------------------------------------------------------
// Cross-cutting limits
// ---------------------------------------------------------------------------

describe("limits", () => {
  test("no payment, no live prices, no allergen claim, silence never authorises", () => {
    assert.equal(BASKET_BUSY_FAMILIES_LIMITS.payment, "none");
    assert.equal(BASKET_BUSY_FAMILIES_LIMITS.livePriceClaim, false);
    assert.equal(BASKET_BUSY_FAMILIES_LIMITS.allergenClaim, false);
    assert.equal(BASKET_BUSY_FAMILIES_LIMITS.silenceAuthorises, false);

    for (const result of [
      sixtySecondCheck({ have: [], need: [], holds: [], useFirst: [] }),
      dealSenseTrueCost({}),
      freshnessGroupedPrompts({ facts: [] }),
      pilotReport({ sessions: [] }),
    ]) {
      assert.equal(result.limits, BASKET_BUSY_FAMILIES_LIMITS);
      assert.equal(result.silenceAuthorises, false);
    }
  });
});
