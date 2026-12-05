import { readFileSync } from 'node:fs';

import { describe, expect, it } from 'vitest';

import { hasImpossibleMacros } from '@/lib/nutrition/trust/macroCheck';

type CatalogFood = { id: string; canonicalName: string; calories: number; protein: number; carbs: number; fat: number };

describe('verified catalog numbers add up', () => {
  it('has no entry whose calories cannot come from its macros', () => {
    const { foods } = JSON.parse(readFileSync('data/nutrition-catalog.json', 'utf8')) as { foods: CatalogFood[] };
    const impossible = foods.filter((food) => hasImpossibleMacros(food)).map((food) => `${food.id}: ${food.calories} kcal, ${food.protein}P ${food.carbs}C ${food.fat}F`);
    expect(impossible).toEqual([]);
  });
});
