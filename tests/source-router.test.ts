import { describe, expect, it } from 'vitest';

import { gateFoodSearchResults, type FoodSearchResult } from '@/lib/food-search';
import { applySearchRoute, classifySearchQuery } from '@/lib/nutrition/search/sourceRouter';
import { finalizeSearchResults } from '@/lib/nutrition/trust/finalize';

function record(name: string, overrides: Partial<FoodSearchResult> = {}): FoodSearchResult {
  return {
    id: `fixture:${name}`, name, brand: null, restaurant: null, sourceLabel: 'USDA verified', sourceType: 'GENERIC_REFERENCE',
    sourceName: 'USDA', providerId: 'usda-fdc', servingQuantity: 1, servingUnit: 'serving', calories: 200, protein: 5, carbs: 30,
    fat: 7, barcode: null, mealType: 'snack', confidenceScore: 0.9, estimated: false, needsReview: false, reason: null,
    sourceReusableMealId: null, items: [], ...overrides,
  };
}
const dbMatch = (name: string, brand: string | null) => record(name, { brand, sourceLabel: 'Database match', sourceType: null, providerId: 'fatsecret', sourceName: 'FatSecret' });

/** What a person sees at #1: gate, route, then the exit check every route runs. */
function shown(query: string, results: FoodSearchResult[]) {
  return finalizeSearchResults(applySearchRoute(query, gateFoodSearchResults([query], results)));
}

const honest = (result: FoodSearchResult | undefined) => !result || ((result.needsReview || result.estimated) && result.sourceLabel === 'Estimated');

describe('source router', () => {
  it.each([
    ['dunkin glazed donut', 'restaurant'],
    ['tacobell crunchwrap', 'restaurant'],
    ['heath bar', 'package'],
    ['zorbix crunch bar', 'package'],
    ['oj', 'generic'],
    ['banana', 'generic'],
    ['jack and coke', 'composite'],
    ['captain morgan and coke', 'composite'],
  ])('%s routes to %s', (query, route) => {
    expect(classifySearchQuery(query)).toBe(route);
  });

  // Every Food Search row from the Dec 2026 coverage sweep where a wrong food came first.
  it.each([
    ['dunkin glazed donut', dbMatch("Dunkin' Donuts coffee ice cream", "Dunkin' Donuts")],
    ['tacobell crunchwrap', record('Taco Bell Crunchy Taco', { restaurant: 'Taco Bell', sourceLabel: 'Restaurant verified', sourceType: 'OFFICIAL_RESTAURANT' })],
    ['chilis chips and queso', dbMatch('SEA QUEST FLAVORED EGG HUNT', null)],
    ['jack and coke', dbMatch('Coca-Cola Classic', 'Coca-Cola')],
    ['heath bar', record('Nutrition bar or meal replacement bar, NFS')],
    ['kind bar', record('Nutrition bar or meal replacement bar, NFS')],
    ['clif builders bar', record('Nutrition bar or meal replacement bar, NFS')],
    ['think high protein bar', dbMatch('South Beach Living High Protein Bar', 'South Beach Living')],
    ['power crunch bar', dbMatch('Zone Perfect Classic Crunch', 'Zone Perfect')],
    ['perfect bar peanut butter', record('Peanut butter')],
    ['owyn protein shake', record('Nutritional drink or shake, high protein, NFS')],
    ['ghost energy drink', record('Energy Drink')],
    ['honey nut cheerios', record("Cereal, O's, honey nut")],
    ['mikes hard lemonade', record('Alcoholic beverage, malt beer, hard lemonade')],
    ['boston baked beans candy', record('Baked beans')],
    ['oatmeal creme pie', record('Pie, oatmeal')],
    ['bob evans mashed potatoes', record('Potato, mashed, NFS')],
    ['elote', dbMatch('Fairlife Core Power Elite 42g Protein Shake', 'Fairlife')],
  ])('%s never shows %s as a match', (query, wrong) => {
    const [top] = shown(query, [wrong]);
    expect(honest(top)).toBe(true);
  });

  it('keeps the chain\'s own dish as a match', () => {
    const [top] = shown('dunkin glazed donut', [record("Dunkin' Glazed Donut", { restaurant: "Dunkin'", sourceLabel: 'Restaurant verified', sourceType: 'OFFICIAL_RESTAURANT' })]);
    expect(top).toMatchObject({ needsReview: false, sourceLabel: 'Restaurant verified' });
  });

  it('puts the general food first for a generic query', () => {
    const results = applySearchRoute('oj', [dbMatch('Tropicana No Calcium OJ', 'Tropicana'), record('Orange juice, 100%, NFS')]);
    expect(results[0]?.name).toBe('Orange juice, 100%, NFS');
  });

  it('never shows a flagged row with a match-style badge', () => {
    for (const label of ['Database match', 'Brand verified', 'USDA verified', 'Restaurant verified'] as const) {
      const [row] = finalizeSearchResults([record('Something', { sourceLabel: label, needsReview: true })]);
      expect(row?.sourceLabel).toBe('Estimated');
    }
    const [favorite] = finalizeSearchResults([record('My oats', { sourceLabel: 'Favorite', needsReview: true })]);
    expect(favorite?.sourceLabel).toBe('Favorite');
  });
});
