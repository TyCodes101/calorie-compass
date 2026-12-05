import { describe, expect, it } from 'vitest';

import { normalizeParsedMealResponse } from '@/lib/ai/normalize';
import { buildFoodSearchResponse, resetFoodSearchCaches } from '@/lib/food-search';
import type { ParsedFoodItem } from '@/lib/ai/types';
import type { NutritionLookupProvider } from '@/lib/nutrition/types';

// Another brand's product the Dec 2026 10,000-product sweep showed as a confident top match. Each is
// either dropped or flagged for review now; none may come back as a confident match.
const wrongTopMatches: Array<[string, string]> = [
  ['A.1. ORIGINAL SAUCE', "Frank's RedHot Original Cayenne Pepper Sauce"],
  ['ONE Peanut Butter Cup', 'Jif Creamy Peanut Butter'],
  ['365 peanut butter', 'Jif Creamy Peanut Butter'],
  ['Snack pack Vanilla', 'Nurri Vanilla Milk Shake'],
  ['Snack Pack zero sugar', 'Coca-Cola Coca-Cola Zero Sugar'],
  ['SunButter organic', 'Kirkland Organic Creamy Peanut Butter'],
  ['Fiber One Brownie', 'Great Value Chocolate Fudge Fiber Brownie Baked Bars'],
  ['Galil rice cakes', 'Quaker Quaker Lightly Salted Rice Cakes'],
  ['Fit & Active Lightly Salted Rice Cakes', 'Quaker Quaker Lightly Salted Rice Cakes'],
  ['Protein One peanut butter', 'Nature Valley Protein Protein Peanut butter Dark Chocolate chewy bar'],
  ['Goldhen Pasture Raised Large Grade A Brown Eggs', 'Golden Eggs Pasture Raised Large Grade A Brown Eggs'],
  ['Yoplait original french vanilla', 'Oui by Yoplait Whole Milk French Style Yogurt Vanilla Blended'],
  // The typo fixer turned brand names into food words ("silk" -> milk, "milka" -> milk, "peace" -> peach).
  ['Silk Almond Creamer', 'Barissimo ALMOND MILK NON-DAIRY CREAMER'],
  ['Silk coconut unsweet', 'Califia Farms Organic Coconut Milk Unsweetened'],
  ['Milka Chocolate', 'CHOCOLATES MARUJA S.L. Milk chocolate bar'],
  ['MALK coconut vanilla', 'So Delicious Dairy Free Coconut Milk Beverage Vanilla Shelf Stable'],
  ['Peace Tea', 'Celsius Celsius Fizz-Free Peach Mango Green Tea'],
  ['Nalley fat free', 'Organic Valley Lactose Free 2% Reduced Fat Milk'],
  ['Nutry Nuts milk choc', 'Cadbury Dairy Milk Fruit and Nut Chocolate Bar'],
  ['Golden Large Eggs', 'Goldhen Large Eggs Grade A'],
  // Adversarial search sweep on the preview, Dec 2026.
  ['nutter butter', 'Butter, NFS'],
  ['prime rib', 'Beef, rib, small end (ribs 10-12), separable lean and fat, trimmed to 1/8" fat, prime, raw'],
  ['spagetti', 'Morrisons free from spagetti'],
  ['cobb salad', 'Signature Select Cobb Salad'],
  ['cinnabon classic roll', 'Roll, sweet, cinnamon bun, frosted'],
  ['spagetti', 'House Foods America Corporation  TOFU SHIRATAKI SPAGETTI'],
];

// The same rule must not cost the right product or a typo of a known brand.
const rightTopMatches: Array<[string, string]> = [
  ['mike and ikes', 'Mike and Ike Original Fruits Chewy Candy'],
  ['hot cheeots', 'Cheetos Flamin Hot Crunchy'],
  ['365 organic peanut butter', '365 by Whole Foods Market Organic Peanut Butter'],
  ['galil rice cakes', 'Galil Rice Cakes Sea Salt'],
  ['150 g cooked lentils', 'Lentils, mature seeds, cooked, boiled'],
  ['silk almond creamer', 'Silk Almond Creamer Vanilla'],
  ['chiken nuggets', 'Chicken Nuggets'],
  ['raw salmon', 'Fish, salmon, Atlantic, farmed, raw'],
  ['cobb salad', 'Cobb salad, no dressing'],
];

function provider(name: string): NutritionLookupProvider {
  const item = {
    food_name: name, quantity: 1, unit: 'serving', calories: 200, protein: 5, carbs: 25, fat: 8, fiber: 0, sugar: 0, sodium: 0,
    notes: null, is_trusted: true, source_type: 'GENERIC_REFERENCE', source_name: 'Open Food Facts', confidence_label: 'Matched',
    provider_used: 'open-food-facts', used_ai_fallback: false,
  } as unknown as ParsedFoodItem;
  return {
    id: 'open-food-facts',
    capabilities: { search: true, barcode: false, details: false, suggest: true },
    getStatus: () => ({ configured: true }),
    lookup: async () => null,
    searchCandidates: async () => [normalizeParsedMealResponse({ needs_clarification: false, clarifying_question: null, meal_type: 'snack', confidence_score: 0.86, items: [item] })],
  } as unknown as NutritionLookupProvider;
}

async function top(query: string, name: string) {
  resetFoodSearchCaches();
  const response = await buildFoodSearchResponse(
    { query, customFoods: [], favoriteMeals: [], recentMeals: [], catalogFoods: [] },
    { providers: [provider(name)], catalogFoods: [], ai: { resolveQuery: async () => null, rankCandidates: async () => null } },
  );
  return response.results[0];
}

describe('accuracy gate: brands the lexicon may not know', () => {
  it.each(wrongTopMatches)('"%s" is never confidently %s', async (query, name) => {
    const result = await top(query, name);
    expect(result === undefined || result.needsReview || result.estimated).toBe(true);
  });

  it.each(rightTopMatches)('"%s" still confidently finds %s', async (query, name) => {
    const result = await top(query, name);
    expect(result?.name).toBe(name);
    expect(result?.needsReview).toBe(false);
  });
});

