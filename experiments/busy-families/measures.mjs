/**
 * Busy-families measures: household-first distribution scorecard and
 * first-run fewer-choices helper.
 *
 * Why this exists
 * ---------------
 * Distribution numbers are easy to inflate and easy to misread. A busy
 * household does not get value from seeing a page, a listing, or a post.
 * Value starts only when the household completes a first run and approves
 * an exact total, and it is only convincing when the household comes back
 * in later weeks without the work quietly being handed back to them.
 *
 * So this module scores, in order:
 *
 *   1. Protected-rule breaches. Any breach fails the household (and the
 *      cohort), however good every other number looks. A breach is never
 *      averaged away or offset by volume.
 *   2. Activation. First run completed AND an exact total approved.
 *      "Approved" here means the household said yes to that exact figure;
 *      it is not a payment, and this module has no payment path.
 *   3. Repeat / keep-using. Completed runs after the first, spread over
 *      distinct weeks, are the evidence that the thing fits a real week.
 *   4. Who carried the work. If activation happened because the household
 *      did most of the tasks, that is reported plainly as household-carried
 *      rather than dressed up as agent leverage.
 *
 * Deliberately demoted:
 *
 *   - Views. Reported as distribution exposure only, with
 *     `countsTowardValue: false`. No number of views can move a verdict.
 *   - Turns saved. An engineering diagnostic only, returned under
 *     `engineeringOnly` with `headline: false`. It never affects a stage,
 *     a rate, or a verdict, and it must not be presented to households as
 *     the benefit.
 *
 * Boundaries
 * ----------
 * Pure functions only: no I/O, no clock, no randomness, no mutation of
 * inputs. Money is integer cents everywhere; float cents are rejected
 * rather than rounded. Nothing here takes payment, fetches live prices,
 * places an order, or makes any allergen/dietary claim. Totals are exact
 * figures supplied by the caller for approval, nothing more.
 */

export const MAX_FIRST_RUN_CHOICES = 2;

export const FIRST_RUN_CHOICE_IDS = Object.freeze([
  'approve-exact-total',
  'change-something',
]);

/**
 * Provisional experiment thresholds, not claims about households.
 * Keep-using defaults to use in at least three distinct weeks: the first
 * week plus returns in two later weeks, so one curious retry is "repeat"
 * evidence but not yet "keep-using" evidence.
 */
export const DEFAULT_THRESHOLDS = Object.freeze({
  minCompletedRunsForRepeat: 2,
  minDistinctWeeksForKeepUsing: 3,
  // At or above this household share of tasks, the household carried it;
  // at or below the complement, the agent carried it; between, shared.
  householdCarriedShareBps: 6000,
});

const BPS = 10000;

// ---------------------------------------------------------------------------
// Validation helpers (internal)
// ---------------------------------------------------------------------------

function isPlainRecord(value) {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

function requireRecord(value, name) {
  if (!isPlainRecord(value)) {
    throw new TypeError(`${name} must be an object`);
  }
  return value;
}

function optionalBoolean(value, name, fallback = false) {
  if (value === undefined) return fallback;
  if (typeof value !== 'boolean') {
    throw new TypeError(`${name} must be a boolean`);
  }
  return value;
}

function nonNegativeInteger(value, name, fallback = 0) {
  if (value === undefined) return fallback;
  if (!Number.isSafeInteger(value) || value < 0) {
    throw new RangeError(`${name} must be a non-negative integer`);
  }
  return value;
}

function integerCents(value, name) {
  if (!Number.isSafeInteger(value) || value < 0) {
    throw new RangeError(
      `${name} must be a non-negative integer number of cents`,
    );
  }
  return value;
}

function resolveThresholds(options) {
  const opts = options === undefined ? {} : requireRecord(options, 'options');
  const thresholds = {
    minCompletedRunsForRepeat:
      opts.minCompletedRunsForRepeat ??
      DEFAULT_THRESHOLDS.minCompletedRunsForRepeat,
    minDistinctWeeksForKeepUsing:
      opts.minDistinctWeeksForKeepUsing ??
      DEFAULT_THRESHOLDS.minDistinctWeeksForKeepUsing,
    householdCarriedShareBps:
      opts.householdCarriedShareBps ??
      DEFAULT_THRESHOLDS.householdCarriedShareBps,
  };

  if (
    !Number.isSafeInteger(thresholds.minCompletedRunsForRepeat) ||
    thresholds.minCompletedRunsForRepeat < 2
  ) {
    throw new RangeError(
      'options.minCompletedRunsForRepeat must be an integer of at least 2',
    );
  }
  if (
    !Number.isSafeInteger(thresholds.minDistinctWeeksForKeepUsing) ||
    thresholds.minDistinctWeeksForKeepUsing < 2
  ) {
    throw new RangeError(
      'options.minDistinctWeeksForKeepUsing must be an integer of at least 2',
    );
  }
  if (
    !Number.isSafeInteger(thresholds.householdCarriedShareBps) ||
    thresholds.householdCarriedShareBps <= BPS / 2 ||
    thresholds.householdCarriedShareBps > BPS
  ) {
    throw new RangeError(
      'options.householdCarriedShareBps must be an integer above 5000 and at most 10000',
    );
  }
  return thresholds;
}

function rateBps(numerator, denominator) {
  if (denominator === 0) return null;
  return Math.round((numerator * BPS) / denominator);
}

// ---------------------------------------------------------------------------
// Money formatting (display only; arithmetic stays in integer cents)
// ---------------------------------------------------------------------------

/**
 * Format integer cents deterministically, e.g. formatCents(4207) is
 * "EUR 42.07". No locale lookup, so tests and logs read the same anywhere.
 */
export function formatCents(cents, currency = 'EUR') {
  integerCents(cents, 'cents');
  if (typeof currency !== 'string' || !/^[A-Z]{3}$/.test(currency)) {
    throw new TypeError('currency must be a three-letter uppercase code');
  }
  const whole = Math.floor(cents / 100);
  const remainder = String(cents % 100).padStart(2, '0');
  return `${currency} ${whole}.${remainder}`;
}

// ---------------------------------------------------------------------------
// Who carried the work
// ---------------------------------------------------------------------------

/**
 * Summarise who carried the work, in discrete tasks/decisions.
 *
 * `work` is `{ householdTasks, agentTasks }` (both default to 0). Shares
 * are integer basis points (10000 = 100%) and always sum to 10000 when any
 * work was recorded, so there is no float drift to explain away.
 *
 * The point is honesty about burden: an "activation" where the household
 * did nearly everything is household-carried, and callers should say so.
 */
export function whoCarriedWork(work = {}, options) {
  requireRecord(work, 'work');
  const { householdCarriedShareBps } = resolveThresholds(options);
  const householdTasks = nonNegativeInteger(
    work.householdTasks,
    'work.householdTasks',
  );
  const agentTasks = nonNegativeInteger(work.agentTasks, 'work.agentTasks');
  const totalTasks = householdTasks + agentTasks;

  if (totalTasks === 0) {
    return {
      householdTasks,
      agentTasks,
      totalTasks,
      householdShareBps: null,
      agentShareBps: null,
      carrier: 'none',
      householdBurdenFlag: false,
    };
  }

  const householdShareBps = Math.round((householdTasks * BPS) / totalTasks);
  const agentShareBps = BPS - householdShareBps;
  const carrier =
    householdShareBps >= householdCarriedShareBps
      ? 'household'
      : householdShareBps <= BPS - householdCarriedShareBps
        ? 'agent'
        : 'shared';

  return {
    householdTasks,
    agentTasks,
    totalTasks,
    householdShareBps,
    agentShareBps,
    carrier,
    householdBurdenFlag: carrier === 'household',
  };
}

// ---------------------------------------------------------------------------
// Household scorecard
// ---------------------------------------------------------------------------

function normaliseProtectedBreaches(value) {
  if (value === undefined) return [];
  if (!Array.isArray(value)) {
    throw new TypeError(
      'record.protectedBreaches must be an array of codes or { code } objects',
    );
  }
  return value.map((breach, index) => {
    const code =
      typeof breach === 'string'
        ? breach
        : isPlainRecord(breach)
          ? breach.code
          : undefined;
    if (typeof code !== 'string' || code.trim() === '') {
      throw new TypeError(
        `record.protectedBreaches[${index}] must have a non-empty code`,
      );
    }
    return code.trim();
  });
}

/**
 * Score one household.
 *
 * Record fields (all optional except as noted):
 *   householdId              string, echoed back (default null)
 *   views                    exposure count; never counts toward value
 *   firstRunStarted          boolean
 *   firstRunCompleted        boolean
 *   firstApprovedTotalCents  integer cents, or null if no exact total was
 *                            approved. Activation needs this AND a
 *                            completed first run.
 *   completedRuns            total completed runs including the first
 *   distinctWeeksUsed        distinct weeks with a completed run
 *   protectedBreaches        array of codes / { code }; any entry fails
 *   work                     { householdTasks, agentTasks }
 *   turnsSaved               integer, may be negative; engineering only
 *
 * Returns facts (activated / repeated / keepUsing) separately from the
 * verdict, so a breached household's activity stays visible while
 * `valueEligible` is false and the verdict is 'fail'.
 */
export function evaluateHouseholdScorecard(record, options) {
  requireRecord(record, 'record');
  const thresholds = resolveThresholds(options);

  const householdId = record.householdId ?? null;
  if (householdId !== null && typeof householdId !== 'string') {
    throw new TypeError('record.householdId must be a string');
  }

  const views = nonNegativeInteger(record.views, 'record.views');
  const firstRunCompleted = optionalBoolean(
    record.firstRunCompleted,
    'record.firstRunCompleted',
  );
  const firstRunStarted = optionalBoolean(
    record.firstRunStarted,
    'record.firstRunStarted',
    firstRunCompleted,
  );

  let firstApprovedTotalCents = null;
  if (
    record.firstApprovedTotalCents !== undefined &&
    record.firstApprovedTotalCents !== null
  ) {
    firstApprovedTotalCents = integerCents(
      record.firstApprovedTotalCents,
      'record.firstApprovedTotalCents',
    );
  }

  const activated = firstRunCompleted && firstApprovedTotalCents !== null;

  const completedRuns = nonNegativeInteger(
    record.completedRuns,
    'record.completedRuns',
    activated ? 1 : 0,
  );
  const distinctWeeksUsed = nonNegativeInteger(
    record.distinctWeeksUsed,
    'record.distinctWeeksUsed',
    completedRuns > 0 ? 1 : 0,
  );
  if (distinctWeeksUsed > completedRuns) {
    throw new RangeError(
      'record.distinctWeeksUsed cannot exceed record.completedRuns',
    );
  }

  const protectedBreachCodes = normaliseProtectedBreaches(
    record.protectedBreaches,
  );
  const protectedBreachCount = protectedBreachCodes.length;

  // Repeat/keep-using only count after activation: extra runs that never
  // reached an approved exact total are effort, not household value.
  const repeated =
    activated && completedRuns >= thresholds.minCompletedRunsForRepeat;
  const keepUsing =
    repeated &&
    distinctWeeksUsed >= thresholds.minDistinctWeeksForKeepUsing;

  const work = whoCarriedWork(record.work ?? {}, thresholds);

  const turnsSaved = record.turnsSaved ?? 0;
  if (!Number.isSafeInteger(turnsSaved)) {
    throw new RangeError('record.turnsSaved must be an integer');
  }

  let stage;
  if (protectedBreachCount > 0) stage = 'failed-protected-breach';
  else if (keepUsing) stage = 'keep-using';
  else if (repeated) stage = 'repeated';
  else if (activated) stage = 'activated';
  else if (firstRunStarted || completedRuns > 0) stage = 'started-not-activated';
  else if (views > 0) stage = 'viewed-only';
  else stage = 'no-evidence';

  const reasons = [];
  if (protectedBreachCount > 0) {
    reasons.push(
      `Protected-rule breach (${protectedBreachCodes.join(', ')}): fails regardless of views, activation, repeat use, or turns saved.`,
    );
  }
  if (!activated && protectedBreachCount === 0) {
    reasons.push(
      views > 0 && !firstRunStarted
        ? 'Views are distribution exposure, not household value; no first run was started.'
        : 'Not activated: activation needs a completed first run and an approved exact total.',
    );
  }
  if (activated && !repeated && protectedBreachCount === 0) {
    reasons.push('Activated once; no repeat run yet, so keep-using is unproven.');
  }
  if (repeated && !keepUsing && protectedBreachCount === 0) {
    reasons.push(
      `Repeated, but use spans ${distinctWeeksUsed} distinct week(s); keep-using needs ${thresholds.minDistinctWeeksForKeepUsing}.`,
    );
  }
  if (keepUsing && protectedBreachCount === 0) {
    reasons.push(
      `Keep-using evidence: ${completedRuns} completed runs across ${distinctWeeksUsed} distinct weeks.`,
    );
  }
  if (work.householdBurdenFlag) {
    reasons.push(
      'The household carried most of the recorded work; do not present this as agent leverage.',
    );
  }

  return {
    householdId,
    stage,
    verdict: protectedBreachCount > 0 ? 'fail' : stage,
    valueEligible: protectedBreachCount === 0,
    activated,
    repeated,
    keepUsing,
    firstApprovedTotalCents,
    completedRuns,
    distinctWeeksUsed,
    protectedBreachCount,
    protectedBreachCodes,
    distributionExposure: {
      views,
      countsTowardValue: false,
    },
    whoCarriedWork: work,
    engineeringOnly: {
      turnsSaved,
      headline: false,
      countsTowardVerdict: false,
    },
    reasons,
  };
}

// ---------------------------------------------------------------------------
// Cohort scorecard
// ---------------------------------------------------------------------------

/**
 * Aggregate household records into one scorecard.
 *
 * Rates are integer basis points over all households in the cohort, and
 * only non-breached households count in the numerators: a breached
 * household stays in the denominator and forces the cohort verdict to
 * 'fail', so breaches cannot be diluted by adding happier households.
 * Views and turns saved are totalled for reporting/diagnostics and are
 * structurally unable to lift the verdict.
 */
export function summariseCohortScorecard(records, options) {
  if (!Array.isArray(records)) {
    throw new TypeError('records must be an array of household records');
  }
  const thresholds = resolveThresholds(options);
  const households = records.map((record) =>
    evaluateHouseholdScorecard(record, thresholds),
  );

  const seenIds = new Set();
  for (const household of households) {
    if (household.householdId === null) continue;
    if (seenIds.has(household.householdId)) {
      throw new RangeError(
        `duplicate householdId in cohort: ${household.householdId}`,
      );
    }
    seenIds.add(household.householdId);
  }

  const total = households.length;
  const breached = households.filter((h) => !h.valueEligible);
  const eligible = households.filter((h) => h.valueEligible);
  const activated = eligible.filter((h) => h.activated).length;
  const repeated = eligible.filter((h) => h.repeated).length;
  const keepUsing = eligible.filter((h) => h.keepUsing).length;
  const views = households.reduce(
    (sum, h) => sum + h.distributionExposure.views,
    0,
  );
  const turnsSaved = households.reduce(
    (sum, h) => sum + h.engineeringOnly.turnsSaved,
    0,
  );
  const work = whoCarriedWork(
    {
      householdTasks: households.reduce(
        (sum, h) => sum + h.whoCarriedWork.householdTasks,
        0,
      ),
      agentTasks: households.reduce(
        (sum, h) => sum + h.whoCarriedWork.agentTasks,
        0,
      ),
    },
    thresholds,
  );

  let verdict;
  if (breached.length > 0) verdict = 'fail';
  else if (total === 0) verdict = 'no-evidence';
  else if (keepUsing > 0) verdict = 'keep-using-evidence';
  else if (repeated > 0) verdict = 'repeat-evidence';
  else if (activated > 0) verdict = 'activation-only';
  else verdict = 'no-activation';

  return {
    verdict,
    households: total,
    valueEligibleHouseholds: eligible.length,
    protectedBreachHouseholds: breached.length,
    protectedBreachCount: breached.reduce(
      (sum, h) => sum + h.protectedBreachCount,
      0,
    ),
    activatedHouseholds: activated,
    repeatedHouseholds: repeated,
    keepUsingHouseholds: keepUsing,
    activationRateBps: rateBps(activated, total),
    repeatRateBps: rateBps(repeated, total),
    keepUsingRateBps: rateBps(keepUsing, total),
    distributionExposure: {
      views,
      countsTowardValue: false,
    },
    whoCarriedWork: work,
    engineeringOnly: {
      turnsSaved,
      headline: false,
      countsTowardVerdict: false,
    },
    thresholds,
    householdResults: households,
  };
}

// ---------------------------------------------------------------------------
// First-run fewer-choices helper
// ---------------------------------------------------------------------------

function exceptionGroupKey(exception, index) {
  requireRecord(exception, `exceptions[${index}]`);
  if (typeof exception.code !== 'string' || exception.code.trim() === '') {
    throw new TypeError(`exceptions[${index}].code must be a non-empty string`);
  }
  const explicit =
    typeof exception.group === 'string' && exception.group.trim() !== ''
      ? exception.group.trim()
      : null;
  if (explicit !== null) return explicit;
  // Fall back to the code's prefix ("missing:milk" -> "missing") so
  // callers who only supply codes still get grouped, not per-item, prompts.
  const prefix = exception.code.trim().split(':')[0].trim();
  return prefix === '' ? 'other' : prefix;
}

/**
 * Group first-run exceptions so the household sees a short grouped summary
 * ("3 missing, 2 substituted") instead of one decision per exception.
 * Groups are sorted by name and codes within a group are sorted, so the
 * output is deterministic for a given input set.
 */
export function groupExceptions(exceptions = []) {
  if (!Array.isArray(exceptions)) {
    throw new TypeError('exceptions must be an array');
  }
  const byGroup = new Map();
  exceptions.forEach((exception, index) => {
    const group = exceptionGroupKey(exception, index);
    const entry = { code: exception.code.trim() };
    if (typeof exception.label === 'string' && exception.label.trim() !== '') {
      entry.label = exception.label.trim();
    }
    if (!byGroup.has(group)) byGroup.set(group, []);
    byGroup.get(group).push(entry);
  });

  return [...byGroup.entries()]
    .sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0))
    .map(([group, items]) => ({
      group,
      count: items.length,
      items: items.sort((a, b) =>
        a.code < b.code ? -1 : a.code > b.code ? 1 : 0,
      ),
    }));
}

/**
 * Build the first-run decision: at most two choices, always the same two.
 *
 *   1. approve-exact-total — approve the exact total, in integer cents,
 *      exactly as shown. Approving is not paying; there is no payment,
 *      checkout, or live-price step behind this choice in this module.
 *   2. change-something — one door into changes, with every exception
 *      grouped underneath it rather than presented as its own choice.
 *
 * However many exceptions there are, `choices.length` stays at
 * MAX_FIRST_RUN_CHOICES. That cap is the feature: a first run for a busy
 * household should ask one question, not twenty.
 */
export function buildFirstRunChoices(input) {
  requireRecord(input, 'input');
  const exactTotalCents = integerCents(
    input.exactTotalCents,
    'input.exactTotalCents',
  );
  const itemCount = nonNegativeInteger(input.itemCount, 'input.itemCount');
  const currency = input.currency ?? 'EUR';
  const exactTotal = formatCents(exactTotalCents, currency);
  const exceptionGroups = groupExceptions(input.exceptions ?? []);
  const exceptionCount = exceptionGroups.reduce(
    (sum, group) => sum + group.count,
    0,
  );

  const choices = [
    {
      id: 'approve-exact-total',
      label: `Approve exact total ${exactTotal}`,
      exactTotalCents,
      exactTotal,
    },
    {
      id: 'change-something',
      label:
        exceptionCount === 0
          ? 'Change something'
          : `Change something (${exceptionCount} grouped exception${exceptionCount === 1 ? '' : 's'})`,
      exceptionGroups,
    },
  ];

  return {
    choices,
    choiceCount: choices.length,
    maxChoices: MAX_FIRST_RUN_CHOICES,
    itemCount,
    exactTotalCents,
    exactTotal,
    exceptionCount,
    exceptionGroups,
    // One grouped prompt for all exceptions, never one prompt per item.
    exceptionPromptCount: exceptionCount === 0 ? 0 : 1,
    boundaries: {
      payment: 'none',
      livePricing: 'none',
      allergenClaims: 'none',
    },
  };
}
