import { describe, expect, it } from 'vitest';

import { gateFoodSearchResults, rankFoodSearchResultsByUserHistory, type FoodSearchResult } from '@/lib/food-search';
import { correctFoodQuery } from '@/lib/nutrition/trust/foodVocabulary';
import { fuzzyIdentityCrossing, gradeSearch } from './fixtures/adversarial-food-queries.mjs';

function record(name: string, overrides: Partial<FoodSearchResult> = {}): FoodSearchResult {
  return {
    id: `fixture:${name}`, name, brand: null, restaurant: null, sourceLabel: 'USDA verified', sourceType: 'GENERIC_REFERENCE',
    sourceName: 'USDA', providerId: 'usda-fdc', servingQuantity: 1, servingUnit: 'cup', calories: 200, protein: 5, carbs: 30,
    fat: 7, barcode: null, mealType: 'snack', confidenceScore: 0.9, estimated: false, needsReview: false, reason: null,
    sourceReusableMealId: null, items: [], ...overrides,
  };
}

const elite = record('Core Power Elite 42g Protein Shake', { brand: 'Fairlife', providerId: 'fatsecret', sourceLabel: 'Database match', sourceType: null });

describe('fuzzy matching never crosses identity', () => {
  it('never lets elote match Core Power Elite', () => {
    const results = gateFoodSearchResults(['elote'], [elite, record('Corn, Mexican street corn (elote)')]);
    expect(results.map((result) => result.name)).toEqual(['Corn, Mexican street corn (elote)']);
  });

  it.each([
    ['kind bar', record('Burger King Whopper', { restaurant: 'Burger King', sourceLabel: 'Restaurant verified', sourceType: 'OFFICIAL_RESTAURANT' })],
    ['poke bowl', record('Coke bowl')],
    ['elote', elite],
  ])('%s never keeps %s as a match', (query, wrong) => {
    const results = gateFoodSearchResults([query], [wrong]);
    expect(results.every((result) => result.needsReview || result.estimated)).toBe(true);
  });

  it('ranks the dish above a record that only shares the container word', () => {
    const ranked = rankFoodSearchResultsByUserHistory({
      query: 'poke bowl', results: [record('Burrito bowl, NFS'), record('Ahi poke, tuna')], favoriteMeals: [], recentMeals: [],
    });
    expect(ranked[0]?.name).toBe('Ahi poke, tuna');
  });

  it('still matches plurals', () => {
    const results = gateFoodSearchResults(['poke bowls'], [record('Poke bowl')]);
    expect(results[0]?.needsReview).toBe(false);
  });

  it.each(['elote', 'poke', 'kind', 'queso'])('the typo fixer leaves %s alone', (word) => {
    expect(correctFoodQuery(word)).toBeNull();
  });

  it('the sweep grader calls a one-letter identity jump critical', () => {
    expect(fuzzyIdentityCrossing('elote', 'Core Power Elite 42g Protein Shake Fairlife')).toEqual({ typed: 'elote', record: 'elite' });
    expect(fuzzyIdentityCrossing('poke bowl', 'Poke bowls')).toBeNull();
    const grade = gradeSearch({ q: 'elote', want: 'elote|corn' }, { results: [{ ...elite, needsReview: true, estimated: true, sourceLabel: 'Estimated' }] });
    expect(grade.issues.map((issue: { code: string }) => issue.code)).toContain('FUZZY_IDENTITY');
    expect(grade.outcome).toBe('wrong');
  });
});
