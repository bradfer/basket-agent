/**
 * Tests for the busy-families measures.
 *
 * The behaviours under test are the household-first rules, not the
 * arithmetic trivia:
 *   - views are exposure, never value;
 *   - activation means first run completed + exact total approved;
 *   - repeat / keep-using need return visits across distinct weeks;
 *   - a protected-rule breach fails outright and cannot be offset;
 *   - who carried the work is reported honestly;
 *   - turns saved is engineering-only and cannot lift any verdict;
 *   - the first run offers at most two choices, exceptions grouped.
 *
 * All money is integer cents. Nothing here exercises payment, live
 * pricing, ordering, or allergen/dietary claims, because the module
 * under test has none of those paths.
 */
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import {
  DEFAULT_THRESHOLDS,
  FIRST_RUN_CHOICE_IDS,
  MAX_FIRST_RUN_CHOICES,
  buildFirstRunChoices,
  evaluateHouseholdScorecard,
  formatCents,
  groupExceptions,
  summariseCohortScorecard,
  whoCarriedWork,
} from './measures.mjs';

const activatedRecord = (overrides = {}) => ({
  householdId: 'household-1',
  views: 3,
  firstRunStarted: true,
  firstRunCompleted: true,
  firstApprovedTotalCents: 6420,
  completedRuns: 1,
  distinctWeeksUsed: 1,
  protectedBreaches: [],
  work: { householdTasks: 1, agentTasks: 9 },
  turnsSaved: 12,
  ...overrides,
});

describe('views are not value', () => {
  it('scores a views-only household as viewed-only, however many views', () => {
    const result = evaluateHouseholdScorecard({ views: 1_000_000 });
    assert.equal(result.stage, 'viewed-only');
    assert.equal(result.verdict, 'viewed-only');
    assert.equal(result.activated, false);
    assert.deepEqual(result.distributionExposure, {
      views: 1_000_000,
      countsTowardValue: false,
    });
  });

  it('gives a cohort with only views a no-activation verdict', () => {
    const cohort = summariseCohortScorecard([
      { householdId: 'a', views: 5000 },
      { householdId: 'b', views: 5000 },
    ]);
    assert.equal(cohort.verdict, 'no-activation');
    assert.equal(cohort.activatedHouseholds, 0);
    assert.equal(cohort.activationRateBps, 0);
    assert.equal(cohort.distributionExposure.views, 10000);
    assert.equal(cohort.distributionExposure.countsTowardValue, false);
  });

  it('reports no-evidence for an empty household and empty cohort', () => {
    assert.equal(evaluateHouseholdScorecard({}).stage, 'no-evidence');
    const cohort = summariseCohortScorecard([]);
    assert.equal(cohort.verdict, 'no-evidence');
    assert.equal(cohort.activationRateBps, null);
    assert.equal(cohort.keepUsingRateBps, null);
  });
});

describe('activation', () => {
  it('requires both a completed first run and an approved exact total', () => {
    assert.equal(
      evaluateHouseholdScorecard(
        activatedRecord({ firstApprovedTotalCents: null }),
      ).stage,
      'started-not-activated',
    );
    assert.equal(
      evaluateHouseholdScorecard(
        activatedRecord({ firstRunCompleted: false, completedRuns: 0, distinctWeeksUsed: 0 }),
      ).activated,
      false,
    );
    const ok = evaluateHouseholdScorecard(activatedRecord());
    assert.equal(ok.activated, true);
    assert.equal(ok.stage, 'activated');
    assert.equal(ok.firstApprovedTotalCents, 6420);
  });

  it('accepts an approved exact total of zero cents', () => {
    const result = evaluateHouseholdScorecard(
      activatedRecord({ firstApprovedTotalCents: 0 }),
    );
    assert.equal(result.activated, true);
  });

  it('rejects float or negative cents instead of rounding them', () => {
    assert.throws(
      () => evaluateHouseholdScorecard(activatedRecord({ firstApprovedTotalCents: 64.2 })),
      /integer number of cents/,
    );
    assert.throws(
      () => evaluateHouseholdScorecard(activatedRecord({ firstApprovedTotalCents: -1 })),
      RangeError,
    );
  });
});

describe('repeat and keep-using', () => {
  it('distinguishes activated, repeated, and keep-using', () => {
    assert.equal(evaluateHouseholdScorecard(activatedRecord()).stage, 'activated');

    const repeated = evaluateHouseholdScorecard(
      activatedRecord({ completedRuns: 2, distinctWeeksUsed: 2 }),
    );
    assert.equal(repeated.repeated, true);
    assert.equal(repeated.keepUsing, false);
    assert.equal(repeated.stage, 'repeated');

    const keepUsing = evaluateHouseholdScorecard(
      activatedRecord({ completedRuns: 4, distinctWeeksUsed: 3 }),
    );
    assert.equal(keepUsing.keepUsing, true);
    assert.equal(keepUsing.stage, 'keep-using');
  });

  it('does not call same-week reruns keep-using', () => {
    const result = evaluateHouseholdScorecard(
      activatedRecord({ completedRuns: 5, distinctWeeksUsed: 1 }),
    );
    assert.equal(result.repeated, true);
    assert.equal(result.keepUsing, false);
  });

  it('does not count repeat runs that never reached activation', () => {
    const result = evaluateHouseholdScorecard(
      activatedRecord({
        firstApprovedTotalCents: null,
        completedRuns: 6,
        distinctWeeksUsed: 4,
      }),
    );
    assert.equal(result.activated, false);
    assert.equal(result.repeated, false);
    assert.equal(result.keepUsing, false);
  });

  it('honours caller-supplied thresholds and validates them', () => {
    const record = activatedRecord({ completedRuns: 2, distinctWeeksUsed: 2 });
    assert.equal(
      evaluateHouseholdScorecard(record, { minDistinctWeeksForKeepUsing: 2 })
        .stage,
      'keep-using',
    );
    assert.throws(
      () => evaluateHouseholdScorecard(record, { minDistinctWeeksForKeepUsing: 1 }),
      RangeError,
    );
    assert.equal(DEFAULT_THRESHOLDS.minDistinctWeeksForKeepUsing, 3);
  });

  it('rejects inconsistent run/week counts', () => {
    assert.throws(
      () =>
        evaluateHouseholdScorecard(
          activatedRecord({ completedRuns: 1, distinctWeeksUsed: 2 }),
        ),
      /cannot exceed/,
    );
  });
});

describe('protected breaches fail outright', () => {
  it('fails a keep-using household with a breach, facts still visible', () => {
    const result = evaluateHouseholdScorecard(
      activatedRecord({
        views: 999999,
        completedRuns: 20,
        distinctWeeksUsed: 12,
        turnsSaved: 100000,
        protectedBreaches: [{ code: 'protected-item-removed' }],
      }),
    );
    assert.equal(result.verdict, 'fail');
    assert.equal(result.stage, 'failed-protected-breach');
    assert.equal(result.valueEligible, false);
    assert.equal(result.activated, true);
    assert.equal(result.keepUsing, true);
    assert.deepEqual(result.protectedBreachCodes, ['protected-item-removed']);
    assert.match(result.reasons[0], /fails regardless/);
  });

  it('accepts breach codes as plain strings and rejects empty codes', () => {
    const result = evaluateHouseholdScorecard(
      activatedRecord({ protectedBreaches: ['budget-cap-exceeded'] }),
    );
    assert.equal(result.protectedBreachCount, 1);
    assert.throws(
      () => evaluateHouseholdScorecard(activatedRecord({ protectedBreaches: ['  '] })),
      TypeError,
    );
  });

  it('fails the whole cohort and keeps breached households in the denominator', () => {
    const cohort = summariseCohortScorecard([
      activatedRecord({ householdId: 'good', completedRuns: 4, distinctWeeksUsed: 3 }),
      activatedRecord({
        householdId: 'breached',
        completedRuns: 4,
        distinctWeeksUsed: 3,
        protectedBreaches: ['never-buy-included'],
      }),
    ]);
    assert.equal(cohort.verdict, 'fail');
    assert.equal(cohort.protectedBreachHouseholds, 1);
    // Only the eligible household counts in numerators; both households
    // stay in the denominator, so rates read 50%, not a flattering 100%.
    assert.equal(cohort.keepUsingHouseholds, 1);
    assert.equal(cohort.keepUsingRateBps, 5000);
    assert.equal(cohort.activationRateBps, 5000);
  });
});

describe('who carried the work', () => {
  it('reports integer basis-point shares that sum to 10000', () => {
    const work = whoCarriedWork({ householdTasks: 1, agentTasks: 2 });
    assert.equal(work.householdShareBps, 3333);
    assert.equal(work.agentShareBps, 6667);
    assert.equal(work.householdShareBps + work.agentShareBps, 10000);
    assert.equal(work.carrier, 'agent');
    assert.equal(work.householdBurdenFlag, false);
  });

  it('flags household-carried work instead of calling it leverage', () => {
    const result = evaluateHouseholdScorecard(
      activatedRecord({ work: { householdTasks: 8, agentTasks: 2 } }),
    );
    assert.equal(result.whoCarriedWork.carrier, 'household');
    assert.equal(result.whoCarriedWork.householdBurdenFlag, true);
    assert.ok(
      result.reasons.some((reason) => reason.includes('household carried')),
    );
  });

  it('calls an even split shared and no recorded work none', () => {
    assert.equal(
      whoCarriedWork({ householdTasks: 5, agentTasks: 5 }).carrier,
      'shared',
    );
    const none = whoCarriedWork({});
    assert.equal(none.carrier, 'none');
    assert.equal(none.householdShareBps, null);
  });

  it('aggregates work across a cohort', () => {
    const cohort = summariseCohortScorecard([
      activatedRecord({ householdId: 'a', work: { householdTasks: 1, agentTasks: 9 } }),
      activatedRecord({ householdId: 'b', work: { householdTasks: 9, agentTasks: 1 } }),
    ]);
    assert.equal(cohort.whoCarriedWork.householdTasks, 10);
    assert.equal(cohort.whoCarriedWork.agentTasks, 10);
    assert.equal(cohort.whoCarriedWork.carrier, 'shared');
  });
});

describe('turns saved is engineering-only and demoted', () => {
  it('cannot lift a views-only household or cohort', () => {
    const result = evaluateHouseholdScorecard({ views: 10, turnsSaved: 100000 });
    assert.equal(result.stage, 'viewed-only');
    assert.deepEqual(result.engineeringOnly, {
      turnsSaved: 100000,
      headline: false,
      countsTowardVerdict: false,
    });

    const cohort = summariseCohortScorecard([
      { householdId: 'a', views: 10, turnsSaved: 100000 },
    ]);
    assert.equal(cohort.verdict, 'no-activation');
    assert.equal(cohort.engineeringOnly.headline, false);
  });

  it('allows negative turns saved as an honest diagnostic', () => {
    const result = evaluateHouseholdScorecard(
      activatedRecord({ turnsSaved: -4 }),
    );
    assert.equal(result.engineeringOnly.turnsSaved, -4);
    assert.equal(result.stage, 'activated');
    assert.throws(
      () => evaluateHouseholdScorecard(activatedRecord({ turnsSaved: 1.5 })),
      RangeError,
    );
  });
});

describe('cohort scorecard', () => {
  it('walks the verdict ladder as evidence strengthens', () => {
    const base = activatedRecord({ householdId: 'a' });
    assert.equal(summariseCohortScorecard([base]).verdict, 'activation-only');
    assert.equal(
      summariseCohortScorecard([
        { ...base, completedRuns: 2, distinctWeeksUsed: 2 },
      ]).verdict,
      'repeat-evidence',
    );
    assert.equal(
      summariseCohortScorecard([
        { ...base, completedRuns: 3, distinctWeeksUsed: 3 },
      ]).verdict,
      'keep-using-evidence',
    );
  });

  it('rejects duplicate household ids rather than double-counting', () => {
    assert.throws(
      () =>
        summariseCohortScorecard([
          activatedRecord({ householdId: 'same' }),
          activatedRecord({ householdId: 'same' }),
        ]),
      /duplicate householdId/,
    );
  });

  it('does not mutate its input records', () => {
    const record = activatedRecord();
    const snapshot = structuredClone(record);
    summariseCohortScorecard([record]);
    assert.deepEqual(record, snapshot);
  });
});

describe('first-run fewer choices', () => {
  it('offers exactly two choices: approve exact total / change something', () => {
    const result = buildFirstRunChoices({
      exactTotalCents: 6420,
      itemCount: 18,
      exceptions: [],
    });
    assert.equal(MAX_FIRST_RUN_CHOICES, 2);
    assert.equal(result.choiceCount, 2);
    assert.deepEqual(
      result.choices.map((choice) => choice.id),
      [...FIRST_RUN_CHOICE_IDS],
    );
    assert.equal(result.choices[0].label, 'Approve exact total EUR 64.20');
    assert.equal(result.choices[0].exactTotalCents, 6420);
    assert.equal(result.choices[1].label, 'Change something');
    assert.equal(result.exceptionPromptCount, 0);
    assert.deepEqual(result.boundaries, {
      payment: 'none',
      livePricing: 'none',
      allergenClaims: 'none',
    });
  });

  it('keeps the two-choice cap however many exceptions there are', () => {
    const exceptions = Array.from({ length: 25 }, (_, i) => ({
      code: `missing:item-${i}`,
    }));
    const result = buildFirstRunChoices({
      exactTotalCents: 100,
      itemCount: 25,
      exceptions,
    });
    assert.equal(result.choices.length, 2);
    assert.equal(result.exceptionCount, 25);
    assert.equal(result.exceptionPromptCount, 1);
    assert.equal(result.exceptionGroups.length, 1);
    assert.equal(result.exceptionGroups[0].group, 'missing');
    assert.equal(result.exceptionGroups[0].count, 25);
    assert.match(result.choices[1].label, /25 grouped exceptions/);
  });

  it('groups exceptions by explicit group, else by code prefix', () => {
    const groups = groupExceptions([
      { code: 'substituted:oat-milk', label: 'Oat milk swapped' },
      { code: 'missing:eggs' },
      { code: 'missing:rice' },
      { code: 'price-moved:coffee', group: 'check-total' },
    ]);
    assert.deepEqual(
      groups.map((group) => [group.group, group.count]),
      [
        ['check-total', 1],
        ['missing', 2],
        ['substituted', 1],
      ],
    );
    assert.deepEqual(
      groups[1].items.map((item) => item.code),
      ['missing:eggs', 'missing:rice'],
    );
    assert.equal(groups[2].items[0].label, 'Oat milk swapped');
  });

  it('rejects float, negative, or missing exact totals', () => {
    assert.throws(
      () => buildFirstRunChoices({ exactTotalCents: 64.2, itemCount: 1 }),
      /integer number of cents/,
    );
    assert.throws(
      () => buildFirstRunChoices({ exactTotalCents: -100, itemCount: 1 }),
      RangeError,
    );
    assert.throws(() => buildFirstRunChoices({ itemCount: 1 }), RangeError);
  });

  it('rejects exceptions without a usable code', () => {
    assert.throws(() => groupExceptions([{ label: 'no code' }]), TypeError);
    assert.throws(() => groupExceptions('missing:eggs'), TypeError);
  });
});

describe('formatCents', () => {
  it('formats integer cents deterministically', () => {
    assert.equal(formatCents(0), 'EUR 0.00');
    assert.equal(formatCents(5), 'EUR 0.05');
    assert.equal(formatCents(6420), 'EUR 64.20');
    assert.equal(formatCents(123456, 'GBP'), 'GBP 1234.56');
  });

  it('rejects non-integer cents and malformed currency codes', () => {
    assert.throws(() => formatCents(1.5), RangeError);
    assert.throws(() => formatCents(100, 'eur'), TypeError);
    assert.throws(() => formatCents(100, 'EURO'), TypeError);
  });
});
