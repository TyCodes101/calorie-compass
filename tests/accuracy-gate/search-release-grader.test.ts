import { describe, expect, it } from 'vitest';

import { gradeSearch, hasSearchReleaseFailure } from '../fixtures/adversarial-food-queries.mjs';

const query = { q: 'White Claw', want: 'white claw', not: 'white bread' };
const correct = { name: 'White Claw Hard Seltzer', sourceLabel: 'Brand verified', calories: 100, protein: 0, carbs: 2, fat: 0 };
const incorrect = { name: 'White Bread', sourceLabel: 'USDA verified', calories: 80, protein: 3, carbs: 14, fat: 1 };

describe('release grading', () => {
  it('fails when a verified wrong food outranks the right food', () => {
    const grade = gradeSearch(query, { results: [incorrect, correct] });
    expect(grade.issues.map(({ code }: { code: string }) => code)).toContain('BURIED');
    expect(hasSearchReleaseFailure(grade)).toBe(true);
  });

  it('fails when a wrong secondary result still carries a verified badge', () => {
    expect(hasSearchReleaseFailure(gradeSearch(query, { results: [correct, { ...incorrect, needsReview: true }] }))).toBe(true);
  });

  it('accepts alcohol energy and distinguishes a deliberately labeled suggestion', () => {
    expect(hasSearchReleaseFailure(gradeSearch(query, { results: [
      correct, { ...incorrect, sourceLabel: 'Estimated', needsReview: true },
    ] }))).toBe(false);
  });

  it('fails a wrong review-required top result with a match-style badge', () => {
    const grade = gradeSearch(query, { results: [{ ...incorrect, sourceLabel: 'Database match', needsReview: true }, correct] });
    expect(grade.issues.map(({ code }: { code: string }) => code)).toContain('WRONG_TOP_BADGED');
    expect(hasSearchReleaseFailure(grade)).toBe(true);
  });

  it('reports a fuzzy identity collision separately', () => {
    const grade = gradeSearch({ q: 'elote', want: 'elote' }, { results: [
      { ...correct, name: 'Core Power Elite', sourceLabel: 'Database match', needsReview: true },
    ] });
    expect(grade.issues.map(({ code }: { code: string }) => code)).toContain('FUZZY_IDENTITY');
  });

  it.each([
    [{ normalized: false }, 'EMPTY_NORMALIZATION'],
    [{ normalized: true, mergedCandidateCount: 2 }, 'EMPTY_ALL_GATED'],
    [{ providers: [{ provider: 'open-food-facts', outcome: 'failed', httpStatus: 429 }] }, 'EMPTY_PROVIDER_FAILED'],
    [{ normalized: true, providers: [] }, 'EMPTY_NO_CANDIDATES'],
  ])('reports the empty result cause for %j', (pipeline_debug, code) => {
    expect(gradeSearch(query, { results: [], pipeline_debug }).issues[0]?.code).toBe(code);
  });

  it('blocks verified calorie errors even when the product name is correct', () => {
    const grade = gradeSearch({ ...query, kcal: [90, 110] }, {
      results: [{ ...correct, calories: 240, servingUnit: 'can' }],
    });
    expect(hasSearchReleaseFailure(grade)).toBe(true);
  });
});
