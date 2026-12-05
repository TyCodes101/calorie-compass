import { describe, expect, it } from 'vitest';

import { gateFoodSearchResults, type FoodSearchResult } from '@/lib/food-search';
import { correctFoodQuery } from '@/lib/nutrition/trust/foodVocabulary';

describe('typo and slang correction', () => {
  it.each([
    ['spagetti', 'spaghetti'],
    ['samon', 'salmon'],
    ['brocoli', 'broccoli'],
    ['quesadila', 'quesadilla'],
    ['chkn tenders', 'chicken tenders'],
    ['avo toast', 'avocado toast'],
    ['choc milk', 'chocolate milk'],
    ['boba', 'bubble tea'],
    ['had like 3 slices of za', 'had like 3 slices of pizza'],
  ])('%s -> %s', (query, expected) => {
    expect(correctFoodQuery(query)).toBe(expected);
  });

  it.each(['salmon', 'chicken tenders', 'big mac', 'kind bar', 'oikos pro', 'celsius'])('leaves "%s" alone', (query) => {
    expect(correctFoodQuery(query)).toBeNull();
  });
});

function record(name: string): FoodSearchResult {
  return {
    id: name, name, brand: null, restaurant: null, sourceLabel: 'USDA verified', sourceType: 'GENERIC_REFERENCE',
    sourceName: 'USDA', providerId: 'usda', servingQuantity: 1, servingUnit: 'cup', calories: 220, protein: 8, carbs: 43, fat: 1.3,
    barcode: null, mealType: 'snack', confidenceScore: 0.8, estimated: false, needsReview: false, reason: null, sourceReusableMealId: null, items: [],
  };
}

it('puts the spelled-right food ahead of a record with the same typo', () => {
  const results = gateFoodSearchResults(['spagetti'], [record('Tofu shirataki spagetti'), record('Spaghetti, cooked')]);
  expect(results[0]!.name).toBe('Spaghetti, cooked');
});
