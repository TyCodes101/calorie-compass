import { describe, expect, it } from 'vitest';

import { normalizeParsedMealResponse } from '@/lib/ai/normalize';
import type { ParsedFoodItem } from '@/lib/ai/types';
import { checkPlausibility } from '@/lib/nutrition/trust/plausibility';

function food(overrides: Partial<ParsedFoodItem> = {}): ParsedFoodItem {
  return normalizeParsedMealResponse({
    needs_clarification: false,
    clarifying_question: null,
    meal_type: 'lunch',
    confidence_score: 0.9,
    items: [{
      food_name: 'Cooked chicken breast', quantity: 1, unit: 'serving', calories: 200,
      protein: 30, carbs: 0, fat: 7, fiber: 0, sugar: 0, sodium: 80,
      confidence_label: 'Matched', source_type: 'GENERIC_REFERENCE', is_trusted: true,
      normalizedGrams: 100,
      nutrition_basis: {
        type: 'per_serving', provider_quantity: 1, provider_unit: 'serving',
        provider_weight_grams: 100, scale_factor: 1,
        base_nutrition: { calories: 200, protein: 30, carbs: 0, fat: 7, fiber: 0, sugar: 0, sodium: 80 },
      },
      ...overrides,
    }],
  }).items[0]!;
}

function reasons(item: ParsedFoodItem, query = '') {
  return checkPlausibility(item, query).map(({ reason }) => reason);
}

describe('food trust plausibility', () => {
  it('uses Atwater energy and accepts a near-boundary macro match', () => {
    expect(reasons(food({ calories: 116, protein: 10, carbs: 10, fat: 4 }))).not.toContain('atwater_mismatch');
    expect(reasons(food({ calories: 125, protein: 10, carbs: 10, fat: 8 }))).toContain('atwater_mismatch');
  });

  it.each([
    ['spinach', 25, 100, true],
    ['spinach', 150, 100, false],
    ['apple', 90, 100, true],
    ['cooked rice', 130, 100, true],
    ['cooked rice', 360, 100, false],
    ['dry rice', 360, 100, true],
    ['chicken breast', 165, 100, true],
    ['cheddar cheese', 400, 100, true],
    ['almonds', 580, 100, true],
    ['olive oil', 884, 100, true],
    ['orange juice', 45, 100, true],
    ['whole milk', 61, 100, true],
    ['oat milk', 45, 100, true],
  ])('checks the density band for %s at %s kcal per %s g', (name, calories, grams, shouldPass) => {
    const item = food({
      food_name: String(name), calories: Number(calories), protein: 1, carbs: 1, fat: 1,
      normalizedGrams: Number(grams),
      nutrition_basis: { type: 'per_serving', provider_quantity: 1, provider_unit: 'serving', provider_weight_grams: Number(grams), scale_factor: 1, base_nutrition: { calories: Number(calories), protein: 1, carbs: 1, fat: 1, fiber: 0, sugar: 0, sodium: 0 } },
    });
    expect(reasons(item).some((reason) => reason.startsWith('density_out_of_band'))).toBe(!shouldPass);
  });

  it('accepts the source weight after scaling the requested portion', () => {
    const item = food({ calories: 180, protein: 6, carbs: 6, fat: 16, normalizedGrams: 15, nutrition_basis: {
      type: 'per_serving', provider_quantity: 1, provider_unit: 'tbsp', provider_weight_grams: 15, scale_factor: 2,
      base_nutrition: { calories: 90, protein: 3, carbs: 3, fat: 8, fiber: 0, sugar: 0, sodium: 0 },
    } });
    expect(reasons(item, '2 tbsp tahini')).not.toContain('energy_density_outlier');
  });

  it('checks macro mass, egg size, bowl and plate serving mass, and scale limits', () => {
    expect(reasons(food({ protein: 60, carbs: 40, fat: 2 }))).toContain('macros_exceed_portion_mass');
    expect(reasons(food({ food_name: 'Egg', unit: 'egg', quantity: 1, normalizedGrams: 35 }), '1 egg')).toContain('egg_mass_out_of_range');
    expect(reasons(food({ food_name: 'Oatmeal bowl', unit: 'bowl', normalizedGrams: 100 }), 'one bowl oatmeal')).toContain('bowl_mass_out_of_range');
    expect(reasons(food({ food_name: 'Pasta plate', unit: 'plate', normalizedGrams: 100 }), 'one plate pasta')).toContain('plate_mass_out_of_range');
    expect(reasons(food({ nutrition_basis: { type: 'per_serving', provider_quantity: 1, provider_unit: 'serving', provider_weight_grams: 100, scale_factor: 25, base_nutrition: { calories: 200, protein: 30, carbs: 0, fat: 7, fiber: 0, sugar: 0, sodium: 80 } } }))).toContain('scale_factor_out_of_range');
  });

  it('checks diet drink calories, high single-item energy, and skips unknown density categories', () => {
    expect(reasons(food({ food_name: 'Diet cola', calories: 20, protein: 0, carbs: 0, fat: 0 }), 'diet cola')).toContain('diet_drink_calorie_outlier');
    expect(reasons(food({ food_name: 'Unknown casserole', calories: 1_700, protein: 30, carbs: 100, fat: 70 }), 'casserole')).toContain('single_item_energy_outlier');
    expect(reasons(food({ food_name: 'Unknown edible', calories: 100, protein: 10, carbs: 10, fat: 4 }))).not.toContain('density_out_of_band');
    expect(reasons(food({ food_name: 'Vodka', calories: 100, protein: 0, carbs: 0, fat: 0 }), 'vodka')).not.toContain('atwater_mismatch');
  });
});
