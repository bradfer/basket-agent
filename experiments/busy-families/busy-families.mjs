// Basket — busy-families core (experiment)
//
// Original, dependency-free helpers for a household weekly-shop check.
// Design rules that run through every function below:
//
//   1. Money is integer cents. Fractional or negative cents are rejected,
//      never rounded into existence.
//   2. Silence never authorises. Missing consent, a missing "needed" flag,
//      or an unanswered prompt is a refusal / an unknown — not a yes.
//   3. Unknown stays unknown. A component that was not supplied is reported
//      as unknown (null totals, named in `unknownComponents`), never as 0.
//   4. No payment, no live prices, no allergen claim. Every figure here is
//      household-supplied, nothing is bought, and "protected" items are
//      household-stated preferences this module does not verify for safety.

export const BASKET_BUSY_FAMILIES_LIMITS = Object.freeze({
  payment: "none",
  livePriceClaim: false,
  allergenClaim: false,
  silenceAuthorises: false,
  moneyUnit: "integer cents, household-supplied",
});

// ---------------------------------------------------------------------------
// Small internal helpers
// ---------------------------------------------------------------------------

function isPlainObject(value) {
  return value !== null && typeof value === "object" && !Array.isArray(value);
}

function clone(value) {
  return value === undefined ? undefined : JSON.parse(JSON.stringify(value));
}

/**
 * Validate an optional money field.
 * Returns the integer cents, or null when the field was not supplied
 * (unknown — which is deliberately different from 0).
 */
function optionalCents(name, value) {
  if (value === undefined || value === null) return null;
  if (!Number.isInteger(value) || value < 0) {
    throw new TypeError(`${name} must be a non-negative integer number of cents`);
  }
  return value;
}

function optionalNonNegativeNumber(name, value) {
  if (value === undefined || value === null) return null;
  if (typeof value !== "number" || !Number.isFinite(value) || value < 0) {
    throw new TypeError(`${name} must be a finite, non-negative number`);
  }
  return value;
}

function firstDefined(...values) {
  return values.find((value) => value !== undefined && value !== null);
}

/** Display name for an item given as a string or an object. */
function itemName(item) {
  if (typeof item === "string") return item.trim();
  if (isPlainObject(item)) {
    const name = firstDefined(item.name, item.label, item.id);
    if (typeof name === "string" && name.trim() !== "") return name.trim();
  }
  throw new TypeError("each item must be a non-empty string or an object with name/label/id");
}

/**
 * Comparison key for an item: case/space-insensitive, with a deliberately
 * small amount of singularisation ("Eggs" ~ "egg", "tomatoes" ~ "tomato").
 * This is a prompt to check, not a product-matching claim.
 */
function itemKey(item) {
  let key = itemName(item).toLowerCase().replace(/\s+/g, " ");
  if (key.endsWith("oes")) key = key.slice(0, -2); // tomatoes -> tomato
  else if (key.endsWith("ies") && key.length > 3) key = `${key.slice(0, -3)}y`;
  else if (key.endsWith("ses")) key = key.slice(0, -2);
  else if (key.endsWith("s") && !key.endsWith("ss")) key = key.slice(0, -1);
  return key;
}

function itemList(name, value, unknown) {
  if (value === undefined || value === null) {
    unknown.push(name);
    return [];
  }
  if (!Array.isArray(value)) throw new TypeError(`${name} must be an array when supplied`);
  return value;
}

function indexByKey(items) {
  const index = new Map();
  for (const item of items) {
    const key = itemKey(item);
    if (!index.has(key)) index.set(key, item);
  }
  return index;
}

// ---------------------------------------------------------------------------
// 1. sixtySecondCheck — duplicates / holds / use-first out, clean need left
// ---------------------------------------------------------------------------

/**
 * The 60-second check before a shop: given what the household already has,
 * what it thinks it needs, what is on hold, and what should be used first,
 * return the clean need list with every exclusion explained.
 *
 * @param {object} input
 * @param {Array} [input.have]     Items already in the house.
 * @param {Array} [input.need]     Items the household thinks it needs.
 * @param {Array} [input.holds]    Items explicitly on hold (do not buy).
 * @param {Array} [input.useFirst] Items to use up before buying more.
 *
 * Any list that is not supplied is reported in `unknown`: the check then
 * cannot claim "no duplicates" for that list, and `complete` is false.
 * The result never authorises a purchase — it is a list for the household
 * to confirm.
 */
export function sixtySecondCheck(input = {}) {
  if (!isPlainObject(input)) throw new TypeError("sixtySecondCheck expects an object");

  const unknown = [];
  const have = itemList("have", input.have, unknown);
  const need = itemList("need", input.need, unknown);
  const holds = itemList("holds", input.holds, unknown);
  const useFirst = itemList("useFirst", input.useFirst, unknown);

  const haveIndex = indexByKey(have);
  const holdsIndex = indexByKey(holds);
  const useFirstIndex = indexByKey(useFirst);

  const duplicates = [];
  const holdsExcluded = [];
  const useFirstExcluded = [];
  const cleanNeed = [];
  const seenNeedKeys = new Set();
  const repeatedInNeed = [];

  for (const item of need) {
    const key = itemKey(item);
    const name = itemName(item);

    if (seenNeedKeys.has(key)) {
      repeatedInNeed.push({ name, reason: "listed more than once in need" });
      continue;
    }
    seenNeedKeys.add(key);

    // Priority: an explicit hold beats everything; then use-first; then a
    // plain duplicate of something already in the house.
    if (holdsIndex.has(key)) {
      holdsExcluded.push({
        name,
        item,
        matchedHold: itemName(holdsIndex.get(key)),
        reason: "on hold — excluded until the household lifts the hold",
      });
    } else if (useFirstIndex.has(key)) {
      useFirstExcluded.push({
        name,
        item,
        matchedUseFirst: itemName(useFirstIndex.get(key)),
        reason: "use what is already open/at home first",
      });
    } else if (haveIndex.has(key)) {
      duplicates.push({
        name,
        item,
        matchedHave: itemName(haveIndex.get(key)),
        reason: "already in the house",
      });
    } else {
      cleanNeed.push(item);
    }
  }

  const useFirstPrompts = useFirst.map((item) => ({
    name: itemName(item),
    alsoInNeed: seenNeedKeys.has(itemKey(item)),
    prompt: `Use ${itemName(item)} first before buying more.`,
  }));

  return {
    complete: unknown.length === 0,
    unknown,
    cleanNeed,
    duplicates,
    holdsExcluded,
    useFirstExcluded,
    repeatedInNeed,
    useFirstPrompts,
    summary: {
      needCount: need.length,
      cleanNeedCount: cleanNeed.length,
      duplicateCount: duplicates.length,
      holdsExcludedCount: holdsExcluded.length,
      useFirstExcludedCount: useFirstExcluded.length,
    },
    // A clean list is not permission to buy. Silence never authorises.
    authorised: false,
    silenceAuthorises: false,
    nextStep: "household-confirmation-required",
    limits: BASKET_BUSY_FAMILIES_LIMITS,
  };
}

// ---------------------------------------------------------------------------
// 2. dealSenseTrueCost — supplied totals, fees, waste, duplicates, attention
// ---------------------------------------------------------------------------

/**
 * True cost of a basket from household-supplied figures only. No live
 * prices are fetched and nothing is paid.
 *
 * All money fields are integer cents. A field that is not supplied is an
 * unknown component: `trueCostCents` is then null and `knownCostCents`
 * holds the sum of what is known. Unknown is never treated as free.
 *
 * Threshold padding: if items are proposed only to reach a free-delivery
 * threshold, padding is refused unless every padding item is explicitly
 * marked `needed: true`. `needed: false` and a missing flag both refuse —
 * silence never authorises padding.
 *
 * @param {object} input
 * @param {number} [input.basketTotalCents]  (alias subtotalCents/itemsTotalCents)
 * @param {number} [input.deliveryFeeCents]
 * @param {number} [input.serviceFeeCents]
 * @param {number} [input.otherFeesCents]
 * @param {number} [input.expectedWasteCents] (alias wasteCents)
 * @param {number} [input.duplicateCostCents] (alias duplicatesCents)
 * @param {number} [input.attentionMinutes]   Time this shop/deal takes.
 * @param {number} [input.attentionValueCentsPerMinute] Household's own value
 *        for that time. Minutes without a rate (or a rate without minutes)
 *        leave attention cost unknown.
 * @param {number} [input.freeDeliveryThresholdCents]
 * @param {Array<{name:string, priceCents:number, needed?:boolean}>}
 *        [input.paddingItems] Items proposed to reach the threshold.
 */
export function dealSenseTrueCost(input = {}) {
  if (!isPlainObject(input)) throw new TypeError("dealSenseTrueCost expects an object");

  const basket = optionalCents(
    "basketTotalCents",
    firstDefined(input.basketTotalCents, input.subtotalCents, input.itemsTotalCents),
  );
  const deliveryFee = optionalCents("deliveryFeeCents", input.deliveryFeeCents);
  const serviceFee = optionalCents("serviceFeeCents", input.serviceFeeCents);
  const otherFees = optionalCents("otherFeesCents", input.otherFeesCents);
  const waste = optionalCents(
    "expectedWasteCents",
    firstDefined(input.expectedWasteCents, input.wasteCents),
  );
  const duplicates = optionalCents(
    "duplicateCostCents",
    firstDefined(input.duplicateCostCents, input.duplicatesCents),
  );
  const threshold = optionalCents(
    "freeDeliveryThresholdCents",
    input.freeDeliveryThresholdCents,
  );

  const attentionMinutes = optionalNonNegativeNumber(
    "attentionMinutes",
    input.attentionMinutes,
  );
  const attentionRate = optionalCents(
    "attentionValueCentsPerMinute",
    input.attentionValueCentsPerMinute,
  );
  const attentionCost =
    attentionMinutes !== null && attentionRate !== null
      ? Math.round(attentionMinutes * attentionRate)
      : null;

  const components = {
    basketTotalCents: basket,
    deliveryFeeCents: deliveryFee,
    serviceFeeCents: serviceFee,
    otherFeesCents: otherFees,
    expectedWasteCents: waste,
    duplicateCostCents: duplicates,
    attentionCostCents: attentionCost,
  };

  const unknownComponents = Object.entries(components)
    .filter(([, value]) => value === null)
    .map(([name]) => name);
  const knownCostCents = Object.values(components)
    .filter((value) => value !== null)
    .reduce((sum, value) => sum + value, 0);
  const trueCostCents = unknownComponents.length === 0 ? knownCostCents : null;

  // --- Threshold padding ---------------------------------------------------
  const paddingItems = input.paddingItems ?? [];
  if (!Array.isArray(paddingItems)) throw new TypeError("paddingItems must be an array");

  let paddingTotalCents = 0;
  let paddingPriceUnknown = false;
  const paddingRefusalReasons = [];
  for (const item of paddingItems) {
    if (!isPlainObject(item)) throw new TypeError("each padding item must be an object");
    const name = itemName(item);
    const price = optionalCents(`paddingItems priceCents for ${name}`, item.priceCents);
    if (price === null) paddingPriceUnknown = true;
    else paddingTotalCents += price;

    if (item.needed !== true) {
      paddingRefusalReasons.push(
        item.needed === false
          ? `${name} is marked not needed`
          : `${name} has no explicit needed:true — silence never authorises padding`,
      );
    }
  }
  if (paddingPriceUnknown) paddingTotalCents = null;

  const thresholdGapCents =
    threshold !== null && basket !== null ? Math.max(0, threshold - basket) : null;

  let paddingRefused = false;
  let recommendation;
  if (paddingItems.length > 0 && paddingRefusalReasons.length > 0) {
    paddingRefused = true;
    recommendation = "refuse-padding";
  } else if (paddingItems.length > 0) {
    // Every padding item is genuinely needed. Still only a suggestion for
    // the household to confirm — never an authorisation to buy.
    recommendation =
      thresholdGapCents !== null &&
      paddingTotalCents !== null &&
      paddingTotalCents >= thresholdGapCents
        ? "needed-items-reach-threshold-household-to-confirm"
        : "needed-items-do-not-reach-threshold";
  } else if (thresholdGapCents !== null && thresholdGapCents > 0) {
    recommendation = "do-not-pad-to-threshold";
  } else if (thresholdGapCents === 0) {
    recommendation = "threshold-already-met";
  } else {
    recommendation = "insufficient-information";
  }

  return {
    components,
    knownCostCents,
    trueCostCents,
    unknownComponents,
    complete: unknownComponents.length === 0,
    attention: {
      minutes: attentionMinutes,
      valueCentsPerMinute: attentionRate,
      costCents: attentionCost,
    },
    threshold: {
      freeDeliveryThresholdCents: threshold,
      gapCents: thresholdGapCents,
      paddingTotalCents: paddingItems.length > 0 ? paddingTotalCents : null,
      paddingRefused,
      paddingRefusalReasons,
    },
    recommendation,
    authorised: false,
    silenceAuthorises: false,
    priceSource: "household-supplied",
    limits: BASKET_BUSY_FAMILIES_LIMITS,
  };
}

// ---------------------------------------------------------------------------
// 3. freshnessGroupedPrompts — dated facts, decay, stale, grouped asks
// ---------------------------------------------------------------------------

/**
 * Household facts go stale. Each fact carries the date it was last
 * confirmed and how many days it stays fresh (`decayDays`). Stale and
 * undated facts are grouped by category into one prompt per group, so a
 * busy household gets a few grouped asks instead of a drip of questions.
 *
 * A stale or undated fact is never assumed to still be true, and no reply
 * (silence) never refreshes it.
 *
 * @param {object|Array} input  `{ facts, now?, defaultDecayDays? }` or a
 *        bare facts array. Each fact: `{ id?, label/name, group/category?,
 *        confirmedAt/lastConfirmedAt?, decayDays/staleAfterDays? }`.
 * @param {Date|string|number} [input.now] Reference time (defaults to now).
 */
export function freshnessGroupedPrompts(input = {}) {
  const facts = Array.isArray(input) ? input : input.facts;
  if (!Array.isArray(facts)) throw new TypeError("freshnessGroupedPrompts expects facts");
  const options = Array.isArray(input) ? {} : input;

  const now = options.now === undefined ? new Date() : new Date(options.now);
  if (Number.isNaN(now.getTime())) throw new TypeError("now must be a valid date");

  const defaultDecayDays = optionalNonNegativeNumber(
    "defaultDecayDays",
    options.defaultDecayDays,
  );

  const assessed = facts.map((fact) => {
    if (!isPlainObject(fact)) throw new TypeError("each fact must be an object");
    const label = itemName(fact);
    const group = firstDefined(fact.group, fact.category, "general");
    if (typeof group !== "string" || group.trim() === "") {
      throw new TypeError("fact group/category must be a non-empty string");
    }

    const confirmedRaw = firstDefined(
      fact.confirmedAt,
      fact.lastConfirmedAt,
      fact.updatedAt,
    );
    const decayDays =
      optionalNonNegativeNumber(
        "decayDays",
        firstDefined(fact.decayDays, fact.staleAfterDays, fact.freshForDays),
      ) ?? defaultDecayDays;

    let status = "unknown";
    let ageDays = null;
    let freshnessScore = null;
    let reason = null;

    if (confirmedRaw === undefined) {
      reason = "no confirmed date — unknown, not assumed current";
    } else if (decayDays === null) {
      reason = "no decay window supplied — cannot judge freshness";
    } else {
      const confirmedAt = new Date(confirmedRaw);
      if (Number.isNaN(confirmedAt.getTime())) {
        reason = "confirmed date is not a valid date";
      } else {
        ageDays = (now.getTime() - confirmedAt.getTime()) / 86_400_000;
        if (ageDays < 0) {
          reason = "confirmed date is in the future — needs checking";
          ageDays = null;
        } else {
          status = ageDays <= decayDays ? "fresh" : "stale";
          freshnessScore =
            decayDays === 0 ? (ageDays === 0 ? 1 : 0) : Math.max(0, 1 - ageDays / decayDays);
          reason =
            status === "fresh"
              ? `confirmed ${Math.floor(ageDays)} day(s) ago, within ${decayDays}-day window`
              : `confirmed ${Math.floor(ageDays)} day(s) ago, past ${decayDays}-day window`;
        }
      }
    }

    return {
      id: fact.id ?? null,
      label,
      group: group.trim(),
      status,
      ageDays,
      decayDays,
      freshnessScore,
      reason,
    };
  });

  const byGroup = new Map();
  for (const fact of assessed) {
    if (!byGroup.has(fact.group)) byGroup.set(fact.group, []);
    byGroup.get(fact.group).push(fact);
  }

  const statusRank = { stale: 0, unknown: 1, fresh: 2 };
  const groups = [...byGroup.entries()]
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([group, groupFacts]) => {
      const sorted = [...groupFacts].sort(
        (a, b) =>
          statusRank[a.status] - statusRank[b.status] || a.label.localeCompare(b.label),
      );
      const toCheck = sorted.filter((fact) => fact.status !== "fresh");
      return {
        group,
        facts: sorted,
        freshCount: sorted.filter((f) => f.status === "fresh").length,
        staleCount: sorted.filter((f) => f.status === "stale").length,
        unknownCount: sorted.filter((f) => f.status === "unknown").length,
        prompt:
          toCheck.length === 0
            ? null
            : `Quick ${group} check, all together: ${toCheck
                .map((f) => `${f.label} (${f.status})`)
                .join("; ")}. Still true?`,
      };
    });

  const prompts = groups.map((g) => g.prompt).filter((prompt) => prompt !== null);

  return {
    groups,
    prompts,
    summary: {
      factCount: assessed.length,
      freshCount: assessed.filter((f) => f.status === "fresh").length,
      staleCount: assessed.filter((f) => f.status === "stale").length,
      unknownCount: assessed.filter((f) => f.status === "unknown").length,
      groupCount: groups.length,
      promptCount: prompts.length,
    },
    // Unanswered prompts leave facts stale/unknown. Silence never refreshes.
    authorised: false,
    silenceAuthorises: false,
    limits: BASKET_BUSY_FAMILIES_LIMITS,
  };
}

// ---------------------------------------------------------------------------
// 4. Household Pack — template, consent-gated export, consent-gated delete
// ---------------------------------------------------------------------------

/**
 * The empty Household Pack template. `protectedItems` are household-stated
 * preferences only; this module makes no allergen or safety claim about
 * them and does not verify them.
 */
export const HOUSEHOLD_PACK_TEMPLATE = Object.freeze({
  schema: "basket.household-pack",
  schemaVersion: 1,
  generation: 0,
  household: Object.freeze({ name: null, members: Object.freeze([]) }),
  have: Object.freeze([]),
  need: Object.freeze([]),
  holds: Object.freeze([]),
  useFirst: Object.freeze([]),
  facts: Object.freeze([]),
  preferences: Object.freeze({}),
  protectedItems: Object.freeze([]),
  notes: null,
});

/** A fresh, mutable pack built from the template plus any overrides. */
export function createHouseholdPack(overrides = {}) {
  if (!isPlainObject(overrides)) throw new TypeError("createHouseholdPack expects an object");
  const pack = { ...clone(HOUSEHOLD_PACK_TEMPLATE), ...clone(overrides) };
  validatePack(pack);
  return pack;
}

function validatePack(pack) {
  if (!isPlainObject(pack)) throw new TypeError("pack must be an object");
  if (
    pack.generation !== undefined &&
    (!Number.isInteger(pack.generation) || pack.generation < 0)
  ) {
    throw new TypeError("pack.generation must be a non-negative integer");
  }
  for (const field of ["have", "need", "holds", "useFirst", "facts", "protectedItems"]) {
    if (pack[field] !== undefined && !Array.isArray(pack[field])) {
      throw new TypeError(`pack.${field} must be an array`);
    }
  }
  return pack;
}

/** Normalise a pack onto the template so exports are always complete. */
function completePack(pack) {
  const merged = { ...clone(HOUSEHOLD_PACK_TEMPLATE), ...clone(pack ?? {}) };
  validatePack(merged);
  return merged;
}

/**
 * Explicit consent only: `true`, or an object with the named action set to
 * exactly `true` (e.g. `{ export: true }`). Anything else — undefined, a
 * string, a truthy non-boolean — is silence, and silence never authorises.
 */
function hasExplicitConsent(consent, action) {
  if (consent === true) return true;
  return isPlainObject(consent) && consent[action] === true;
}

/** Accept either `({ pack, consent, ... })` or `(pack, consent)`. */
function packArgs(args, action) {
  const [first, second] = args;
  if (isPlainObject(first) && ("pack" in first || "consent" in first)) {
    return { pack: first.pack, consent: first.consent, exportedAt: first.exportedAt };
  }
  return { pack: first, consent: second, exportedAt: undefined, action };
}

/**
 * Export a Household Pack as JSON — only with explicit consent.
 * Without it: `{ ok: false, refused: true, json: null }`.
 * `exportedAt` is whatever the caller supplies (null when not supplied;
 * this module does not invent a timestamp).
 */
export function householdPackExport(...args) {
  const { pack, consent, exportedAt } = packArgs(args, "export");

  if (!hasExplicitConsent(consent, "export")) {
    return {
      ok: false,
      refused: true,
      reason: "explicit consent required — silence never authorises export",
      json: null,
      pack: null,
      generation: null,
      exportedAt: null,
      silenceAuthorises: false,
      limits: BASKET_BUSY_FAMILIES_LIMITS,
    };
  }

  const complete = completePack(pack);
  return {
    ok: true,
    refused: false,
    reason: null,
    json: JSON.stringify(complete, null, 2),
    pack: complete,
    generation: complete.generation,
    exportedAt: exportedAt ?? null,
    silenceAuthorises: false,
    limits: BASKET_BUSY_FAMILIES_LIMITS,
  };
}

/**
 * Delete a Household Pack — only with explicit consent. On success the
 * result is the empty template with `generation` incremented by one, so a
 * later restore/sync can tell the empty pack is newer than the deleted one
 * rather than resurrecting it. Without consent the pack is returned
 * unchanged and nothing is deleted.
 */
export function householdPackDelete(...args) {
  const { pack, consent } = packArgs(args, "delete");

  if (!hasExplicitConsent(consent, "delete")) {
    return {
      ok: false,
      refused: true,
      deleted: false,
      reason: "explicit consent required — silence never authorises delete",
      pack: pack === undefined ? null : clone(validatePack(pack)),
      generation: isPlainObject(pack) ? (pack.generation ?? null) : null,
      silenceAuthorises: false,
      limits: BASKET_BUSY_FAMILIES_LIMITS,
    };
  }

  const previousGeneration = isPlainObject(pack) ? (pack.generation ?? 0) : 0;
  if (!Number.isInteger(previousGeneration) || previousGeneration < 0) {
    throw new TypeError("pack.generation must be a non-negative integer");
  }

  const empty = { ...clone(HOUSEHOLD_PACK_TEMPLATE), generation: previousGeneration + 1 };
  return {
    ok: true,
    refused: false,
    deleted: true,
    reason: null,
    pack: empty,
    generation: empty.generation,
    silenceAuthorises: false,
    limits: BASKET_BUSY_FAMILIES_LIMITS,
  };
}

// ---------------------------------------------------------------------------
// 5. pilotReport — household-first scoring
// ---------------------------------------------------------------------------

const PILOT_MEASURES = [
  ["mentalLoad", "mentalLoad"],
  ["minutes", "minutes"],
  ["duplicates", "duplicates"],
  ["asks", "asks"],
];

function measurePair(session, base) {
  const before = optionalNonNegativeNumber(
    `${base}Before`,
    firstDefined(session[`${base}Before`], session[base]?.before),
  );
  const after = optionalNonNegativeNumber(
    `${base}After`,
    firstDefined(session[`${base}After`], session[base]?.after),
  );
  return { before, after };
}

/**
 * Score a pilot the household-first way: did mental load, minutes,
 * duplicates and asks go down, who carried the work, and were there zero
 * protected breaches? Spend is deliberately not scored, and a single
 * protected breach fails the pilot no matter how good the other numbers
 * look. Missing measures stay unknown — they are never scored as zero or
 * as improvement.
 *
 * @param {object} input
 * @param {Array} [input.sessions] Each session may carry
 *        `mentalLoadBefore/After`, `minutesBefore/After`,
 *        `duplicatesBefore/After`, `asksBefore/After`,
 *        `carriedBy` (who carried it), and `protectedBreaches`.
 *        A single aggregate object with the same before/after fields is
 *        also accepted.
 * @param {number} [input.protectedBreaches] Aggregate breach count, used
 *        when sessions do not carry their own.
 */
export function pilotReport(input = {}) {
  if (!isPlainObject(input)) throw new TypeError("pilotReport expects an object");

  const sessions = Array.isArray(input.sessions)
    ? input.sessions
    : Array.isArray(input.observations)
      ? input.observations
      : [input];
  for (const session of sessions) {
    if (!isPlainObject(session)) throw new TypeError("each session must be an object");
  }

  const unknown = [];
  const measures = {};
  const measureScores = [];

  for (const [key, base] of PILOT_MEASURES) {
    let beforeTotal = 0;
    let afterTotal = 0;
    let knownSessions = 0;

    for (const session of sessions) {
      const { before, after } = measurePair(session, base);
      if (before !== null && after !== null) {
        beforeTotal += before;
        afterTotal += after;
        knownSessions += 1;
      }
    }

    if (knownSessions === 0) {
      unknown.push(key);
      measures[key] = {
        known: false,
        before: null,
        after: null,
        delta: null,
        improvement: null,
        improvementPct: null,
        knownSessions: 0,
      };
      continue;
    }

    const improvement = beforeTotal - afterTotal;
    const improvementPct = beforeTotal > 0 ? improvement / beforeTotal : null;
    // 50 = no change, 100 = eliminated, 0 = doubled (or worse).
    const score =
      improvementPct === null
        ? afterTotal === 0
          ? 50
          : 0
        : Math.min(100, Math.max(0, 50 + 50 * improvementPct));
    if (score !== null) measureScores.push(score);

    measures[key] = {
      known: true,
      before: beforeTotal,
      after: afterTotal,
      delta: afterTotal - beforeTotal,
      improvement,
      improvementPct,
      knownSessions,
    };
  }

  // Who carried the work — distribution, plus a concentration flag so a
  // "win" that just shifts everything onto one person is visible.
  const carriedCounts = {};
  let carriedUnknown = 0;
  for (const session of sessions) {
    const carrier = firstDefined(session.carriedBy, session.whoCarried);
    if (typeof carrier === "string" && carrier.trim() !== "") {
      const name = carrier.trim();
      carriedCounts[name] = (carriedCounts[name] ?? 0) + 1;
    } else {
      carriedUnknown += 1;
    }
  }
  const carriedKnown = Object.values(carriedCounts).reduce((a, b) => a + b, 0);
  const carriedShares = Object.fromEntries(
    Object.entries(carriedCounts).map(([name, count]) => [
      name,
      carriedKnown > 0 ? count / carriedKnown : null,
    ]),
  );
  const maxShare = carriedKnown > 0 ? Math.max(...Object.values(carriedShares)) : null;
  const loadConcentrated = carriedKnown > 1 && maxShare === 1;
  if (carriedKnown === 0) unknown.push("whoCarried");

  // Protected breaches: zero is the only passing number, and unknown is
  // not zero.
  let protectedBreaches = null;
  const sessionBreaches = sessions.map((session) =>
    optionalCents("protectedBreaches", session.protectedBreaches),
  );
  if (sessionBreaches.some((value) => value !== null)) {
    if (sessionBreaches.some((value) => value === null)) unknown.push("protectedBreaches(partial)");
    protectedBreaches = sessionBreaches
      .filter((value) => value !== null)
      .reduce((a, b) => a + b, 0);
  } else if (input.protectedBreaches !== undefined && input.protectedBreaches !== null) {
    protectedBreaches = optionalCents("protectedBreaches", input.protectedBreaches);
  } else {
    unknown.push("protectedBreaches");
  }
  const protectedBreachesZero =
    protectedBreaches === null || unknown.includes("protectedBreaches(partial)")
      ? null
      : protectedBreaches === 0;

  const score =
    measureScores.length === 0
      ? null
      : Math.round((measureScores.reduce((a, b) => a + b, 0) / measureScores.length) * 10) / 10;

  let verdict;
  let pass;
  if (protectedBreaches !== null && protectedBreaches > 0) {
    verdict = "fail-protected-breach";
    pass = false;
  } else if (protectedBreachesZero === null) {
    verdict = "inconclusive-unknown-protected-breaches";
    pass = null;
  } else if (score === null) {
    verdict = "inconclusive-no-known-measures";
    pass = null;
  } else if (score >= 60) {
    verdict = loadConcentrated ? "promising-but-load-concentrated" : "promising";
    pass = true;
  } else if (score >= 50) {
    verdict = "mixed";
    pass = false;
  } else {
    verdict = "not-helping";
    pass = false;
  }

  return {
    householdFirst: true,
    spendScored: false,
    score,
    verdict,
    pass,
    measures,
    whoCarried: {
      counts: carriedCounts,
      shares: carriedShares,
      knownSessions: carriedKnown,
      unknownSessions: carriedUnknown,
      loadConcentrated,
    },
    protectedBreaches,
    protectedBreachesZero,
    sessionCount: sessions.length,
    unknown,
    authorised: false,
    silenceAuthorises: false,
    limits: BASKET_BUSY_FAMILIES_LIMITS,
  };
}
