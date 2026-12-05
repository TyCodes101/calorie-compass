import { describe, expect, it } from 'vitest';
import type { CachedNutritionFood } from '@prisma/client';

import { cachedFoodToSearchResult, isUsableCachedFood } from '@/lib/nutrition/source-cache';

function row(overrides: Partial<CachedNutritionFood> = {}): CachedNutritionFood {
  return {
    id: 'c1',
    provider: 'USDA_FDC',
    providerId: '123',
    barcode: '012345678905',
    normalizedQuery: null,
    name: 'Example Granola Bar',
    brand: 'Example',
    servingQuantity: 1,
    servingUnit: 'bar',
    calories: 190,
    protein: 4,
    carbs: 29,
    fat: 7,
    fiber: 2,
    sugar: 11,
    sodium: 150,
    rawPayload: null,
    createdAt: new Date(),
    updatedAt: new Date(),
    ...overrides,
  };
}

describe('legacy CachedNutritionFood rows', () => {
  it('are never labeled brand-verified', () => {
    const result = cachedFoodToSearchResult(row());
    expect(result.sourceLabel).toBe('Database match');
    expect(result.confidenceScore).toBeLessThan(1);
    expect(result.items[0]?.confidence_label).toBe('Matched');
  });

  it('accept a plausible row', () => {
    expect(isUsableCachedFood(row())).toBe(true);
  });

  it.each([
    ['zero calories with real macros', { calories: 0 }],
    ['calories far below the macros', { calories: 60 }],
    ['per-100g row denser than pure fat', { servingQuantity: 100, servingUnit: 'g', calories: 1_200, fat: 130, carbs: 0, protein: 0 }],
    ['no serving size', { servingQuantity: 0 }],
    ['blank name', { name: ' ' }],
  ])('reject %s', (_label, overrides) => {
    expect(isUsableCachedFood(row(overrides))).toBe(false);
  });
});
