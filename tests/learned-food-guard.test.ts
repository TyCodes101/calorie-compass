import { describe, expect, it } from 'vitest';

import type { ParsedFoodItem } from '@/lib/ai/types';
import {
  buildLearnedFoodItem,
  isPlausibleLearnedFood,
  learnedFoodsFromMealEdit,
  shouldRememberUnderLoggedName,
  type LearnedFood,
} from '@/lib/nutrition/learnedFoods';

import { createQaItem } from './utils/assistantQaHarness';

function logged(name: string, calories: number, macros: Partial<ParsedFoodItem> = {}): ParsedFoodItem {
  return createQaItem({ food_name: name, quantity: 1, unit: 'serving', calories, protein: 20, carbs: 30, fat: 8, ...macros });
}

function remembered(overrides: Partial<LearnedFood> = {}): LearnedFood {
  return {
    matchKey: 'smoothie', foodName: 'Green protein smoothie', quantity: 1, unit: 'serving',
    calories: 380, protein: 32, carbs: 45, fat: 8, fiber: 6, sugar: 28, sodium: 180, ...overrides,
  };
}

describe('learned foods never poison a different food', () => {
  it('keeps the logged name only when the correction is the same kind of food', () => {
    expect(shouldRememberUnderLoggedName('smoothie', 'green protein smoothie')).toBe(true);
    expect(shouldRememberUnderLoggedName('bagel', 'bagel')).toBe(true);
    expect(shouldRememberUnderLoggedName('milkshake', 'protein shake')).toBe(false);
    expect(shouldRememberUnderLoggedName('grilled chicken breast', 'chicken caesar wrap')).toBe(false);
  });

  it('a misheard food is remembered only under the name the person gave it', () => {
    const learned = learnedFoodsFromMealEdit([logged('Milkshake', 600)], [logged('Fairlife protein shake', 150, { protein: 30, carbs: 4, fat: 2.5 })]);
    expect(learned.map((food) => food.matchKey)).toEqual(['fairlife protein shake']);
  });

  it('does not remember a typo that the macros cannot support', () => {
    expect(learnedFoodsFromMealEdit([logged('Smoothie', 250)], [logged('Smoothie', 38_000)])).toEqual([]);
    // 40 g protein alone is 160 kcal, so 50 kcal is impossible.
    expect(learnedFoodsFromMealEdit([logged('Smoothie', 250)], [logged('Smoothie', 50, { protein: 40 })])).toEqual([]);
  });

  it('skips stored rows that fail the checks so the normal lookup runs', () => {
    const typo = remembered({ calories: 38_000 });
    expect(buildLearnedFoodItem({ name: 'smoothie', brand: null, quantity: 1, unit: null }, [typo])).toBeNull();
    const zero = remembered({ calories: 0 });
    expect(buildLearnedFoodItem({ name: 'smoothie', brand: null, quantity: 1, unit: null }, [zero])).toBeNull();
    expect(buildLearnedFoodItem({ name: 'smoothie', brand: null, quantity: 1, unit: null }, [remembered()])?.calories).toBe(380);
  });

  it('accepts honest low-calorie and fiber-heavy foods', () => {
    expect(isPlausibleLearnedFood(remembered({ calories: 5, protein: 0, carbs: 1, fat: 0, fiber: 0 }))).toBe(true);
    expect(isPlausibleLearnedFood(remembered({ calories: 190, protein: 20, carbs: 25, fat: 7, fiber: 14 }))).toBe(true);
  });
});

describe('stored food audit', async () => {
  const { auditRows, learnedFoodProblems, renderAudit, storedFoodProblems } = await import('@/lib/nutrition/trust/storedFoodAudit');
  const base = { id: 'r1', name: 'Granola bar', quantity: 1, unit: 'bar', calories: 190, protein: 4, carbs: 29, fat: 7, fiber: 2 };

  it('passes a clean row and names each problem on a bad one', () => {
    expect(storedFoodProblems(base)).toEqual([]);
    expect(storedFoodProblems({ ...base, calories: 0 })).toEqual(expect.arrayContaining(['zero_calories_with_macros', 'impossible_macros']));
    expect(storedFoodProblems({ ...base, calories: 9_000, fat: 1_000 })).toContain('over_5000_kcal');
    expect(storedFoodProblems({ ...base, quantity: 0 })).toContain('no_serving');
  });

  it('flags a learned food remembered under a different kind of food', () => {
    expect(learnedFoodProblems({ ...base, matchKey: 'granola bar' })).toEqual([]);
    expect(learnedFoodProblems({ ...base, matchKey: 'milkshake' })).toContain('remembered_under_other_food');
  });

  it('reports ids and counts, never food names', () => {
    const report = renderAudit([auditRows('Custom foods', [base, { ...base, id: 'r2', name: 'Secret family recipe', calories: 0 }], storedFoodProblems)]);
    expect(report).toContain('Scanned 2, flagged 1.');
    expect(report).toContain('r2');
    expect(report).not.toContain('Secret family recipe');
  });
});
