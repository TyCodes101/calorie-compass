import { describe, expect, it } from 'vitest';

import { buildFoodSearchResponse } from '@/lib/food-search';
import { normalizeParsedMealResponse } from '@/lib/ai/normalize';
import { finalizeSearchResults } from '@/lib/nutrition/trust/finalize';
import { hasImpossibleMacros } from '@/lib/nutrition/trust/macroCheck';
import catalog from '@/data/nutrition-catalog.json';
import { gradeSearch, hasSearchReleaseFailure, searchCases } from '../fixtures/adversarial-food-queries.mjs';
import baseline from '../fixtures/search-coverage-baseline.json';

describe('search coverage replay', () => {
  it.each(baseline)('avoids a trusted wrong result for $q', async ({ q, top }) => {
    const testCase = searchCases.find((entry: { q: string }) => entry.q === q);
    expect(testCase).toBeDefined();
    const providerName = top?.split(' | ')[0];
    const response = await buildFoodSearchResponse({ query: q, customFoods: [], favoriteMeals: [], recentMeals: [] }, {
      catalogFoods: [],
      providers: [{
        id: 'usda-fdc',
        lookup: async () => providerName ? normalizeParsedMealResponse({
          meal_type: 'snack', confidence_score: 0.9, needs_clarification: false,
          items: [{
            food_name: providerName, quantity: 1, unit: 'g', calories: 0,
            source_type: 'GENERIC_REFERENCE', is_trusted: true, provider_used: 'usda-fdc',
          }],
        }) : null,
      }],
      ai: { resolveQuery: async () => null, rankCandidates: async () => null },
    });
    const results = finalizeSearchResults(response.results);
    expect(results.filter((result) => result.needsReview || result.estimated).every((result) => result.sourceLabel === 'Estimated')).toBe(true);
    expect(hasSearchReleaseFailure(gradeSearch(testCase, { results }))).toBe(false);
  });
});

const coveredMenu = [
  ['cinnabon classic roll', 'cinnabon_classic_roll', 880],
  ['in n out double double', 'in_n_out_double_double', 610],
  ['shake shack shackburger', 'shake_shack_single_shackburger', 500],
] as const;

it.each(coveredMenu)('returns the official serving for %s', async (query, id, calories) => {
  const response = await buildFoodSearchResponse({ query, customFoods: [], favoriteMeals: [], recentMeals: [] }, {
    providers: [], ai: { resolveQuery: async () => null, rankCandidates: async () => null },
  });
  expect(response.results[0]).toMatchObject({ id: `catalog:${id}`, calories, sourceLabel: 'Restaurant verified' });
});

it('keeps citations and plausible nutrition on the new catalog rows', () => {
  const dated = catalog.foods.filter((row) => 'retrievedAt' in row);
  expect(dated.length).toBeGreaterThanOrEqual(7);
  for (const row of dated) {
    expect(row).toMatchObject({ sourceUrl: expect.stringMatching(/^https:\/\//), retrievedAt: expect.stringMatching(/^\d{4}-\d{2}-\d{2}$/) });
    expect(hasImpossibleMacros(row)).toBe(false);
    expect(row.aliases.length).toBeGreaterThan(0);
  }
});
