import { readFileSync } from 'node:fs';

import { describe, expect, it } from 'vitest';

import { buildFoodSearchResponse, resetFoodSearchCaches } from '@/lib/food-search';
import { hasImpossibleMacros } from '@/lib/nutrition/trust/macroCheck';

type Row = { id: string; canonicalName: string; calories: number; protein: number; carbs: number; fat: number; sourceId: string; sourceUrl?: string; retrievedAt?: string; aliases: string[] };
const catalog = JSON.parse(readFileSync('data/nutrition-catalog.json', 'utf8')) as { foods: Row[]; sources: Array<{ id: string; sourceType: string }> };

// Rows added for the Dec 2026 search coverage work. Every one was copied from the chain's own page
// or PDF; the test keeps it that way.
const sourcedRows = [
  'cinnabon_classic_roll', 'cinnabon_minibon', 'innout_double_double', 'innout_cheeseburger', 'innout_hamburger',
  'innout_french_fries', 'mcdonalds_hash_browns', 'starbucks_pink_drink_grande',
];

describe('sourced restaurant rows', () => {
  it('every row that names a source URL also says when it was retrieved', () => {
    const missing = catalog.foods.filter((food) => food.sourceUrl || food.retrievedAt)
      .filter((food) => !/^https:\/\//.test(food.sourceUrl ?? '') || !/^\d{4}-\d{2}-\d{2}$/.test(food.retrievedAt ?? ''));
    expect(missing.map((food) => food.id)).toEqual([]);
  });

  it.each(sourcedRows)('%s has a source, a retrieval date and numbers that add up', (id) => {
    const row = catalog.foods.find((food) => food.id === id);
    expect(row?.sourceUrl).toMatch(/^https:\/\//);
    expect(row?.retrievedAt).toMatch(/^\d{4}-\d{2}-\d{2}$/);
    expect(catalog.sources.find((source) => source.id === row?.sourceId)?.sourceType).toBe('OFFICIAL_RESTAURANT');
    expect(hasImpossibleMacros(row!)).toBe(false);
  });

  it.each([
    ['cinnabon classic roll', 'Cinnabon Classic Roll', 880],
    ['in n out double double', 'In-N-Out Double-Double', 610],
    ['hashbrown mcdonalds', "McDonald's Hash Browns", 140],
    ['starbucks pink drink', 'Starbucks Pink Drink Grande', 140],
    ['starbux pink drink', 'Starbucks Pink Drink Grande', 140],
    ['bk whopper', 'Burger King Whopper', 670],
    ['big mak', "McDonald's Big Mac", 590],
  ])('"%s" finds %s from the chain\'s own numbers', async (query, name, calories) => {
    resetFoodSearchCaches();
    const response = await buildFoodSearchResponse({ query, customFoods: [], favoriteMeals: [], recentMeals: [] }, { providers: [] });
    expect(response.results[0]).toMatchObject({ name, calories, sourceLabel: 'Restaurant verified', needsReview: false });
  });
});
