import { readFileSync } from 'node:fs';

import { describe, expect, it } from 'vitest';

import type { ParsedFoodItem } from '@/lib/ai/types';
import type { FoodSearchResult } from '@/lib/food-search';
import {
  applyHotfixesToAssistant,
  applyHotfixesToMeal,
  applyHotfixesToSearch,
  applyHotfixToItem,
  blockedReason,
  containsPhrase,
  parseHotfixRows,
  type FoodHotfixRule,
} from '@/lib/nutrition/trust/hotfixes';

const item = (overrides: Partial<ParsedFoodItem> = {}): ParsedFoodItem => ({
  food_name: 'Puffed brown rice cakes',
  quantity: 1,
  unit: 'cup',
  calories: 380,
  protein: 8,
  carbs: 80,
  fat: 3,
  fiber: 0,
  sugar: 0,
  sodium: 0,
  confidence_label: 'Matched',
  source_type: 'GENERIC_REFERENCE',
  source_name: 'USDA FoodData Central',
  is_trusted: true,
  userTextSpan: 'a cup of brown rice',
  normalizedGrams: 195,
  notes: null,
  ...overrides,
});

const result = (overrides: Partial<FoodSearchResult> = {}): FoodSearchResult => ({
  id: 'usda-1', name: 'White bread', brand: null, restaurant: null, sourceLabel: 'USDA verified', sourceType: 'GENERIC_REFERENCE',
  sourceName: 'USDA FoodData Central', providerId: 'usda', servingQuantity: 28, servingUnit: 'g', calories: 74, protein: 2.6,
  carbs: 13.8, fat: 0.9, barcode: null, mealType: 'snack', confidenceScore: 0.9, estimated: false, needsReview: false, reason: null,
  sourceReusableMealId: null, items: [], ...overrides,
});

const rules = (rows: Array<Omit<Partial<FoodHotfixRule>, 'action'> & { action: string; recordMatch: string }>) =>
  parseHotfixRows(rows.map((row, index) => ({ id: `r${index}`, queryMatch: null, replacement: null, note: 'test', ...row })));

describe('containsPhrase', () => {
  it('matches whole words, with plural last words', () => {
    expect(containsPhrase('Puffed brown rice cakes', 'rice cake')).toBe(true);
    expect(containsPhrase('Chicken McNuggets', 'mcnugget')).toBe(true);
    expect(containsPhrase('Licorice twists', 'rice')).toBe(false);
    expect(containsPhrase('Brown rice', 'puffed brown rice')).toBe(false);
  });
});

describe('parseHotfixRows', () => {
  it('drops unknown actions and empty matches, and downgrades a replace without numbers to review', () => {
    const parsed = rules([
      { action: 'delete', recordMatch: 'bread' },
      { action: 'block', recordMatch: '  ' },
      { action: 'replace', recordMatch: 'bread', replacement: { kcal: 'lots' } as never },
    ]);
    expect(parsed).toHaveLength(1);
    expect(parsed[0]!.action).toBe('review');
  });
});

describe('chat items', () => {
  it('a blocked record for a query goes to Needs Review and loses trust', () => {
    const fixed = applyHotfixToItem(item(), rules([{ action: 'block', recordMatch: 'puffed brown rice', queryMatch: 'brown rice' }]));
    expect(fixed.confidence_label).toBe('Needs Review');
    expect(fixed.is_trusted).toBe(false);
    expect(fixed.notes).toContain(blockedReason);
  });

  it('a query rule only fires on the words it names', () => {
    const rule = rules([{ action: 'block', recordMatch: 'puffed brown rice', queryMatch: 'brown rice' }]);
    const other = item({ userTextSpan: 'puffed rice cereal', original_user_text: null, matched_query: null });
    expect(applyHotfixToItem(other, rule)).toBe(other);
  });

  it('replace sets new numbers from grams and never keeps Verified', () => {
    const fixed = applyHotfixToItem(
      item({ food_name: 'Brown rice, cooked', confidence_label: 'Verified', calories: 500 }),
      rules([{ action: 'replace', recordMatch: 'brown rice cooked', replacement: { kcal: 123, proteinG: 2.7, carbsG: 25.6, fatG: 1, sourceName: 'USDA SR Legacy 169704' } }]),
    );
    expect(fixed.calories).toBe(240);
    expect(fixed.carbs).toBe(49.9);
    expect(fixed.confidence_label).toBe('Matched');
    expect(fixed.source_name).toBe('USDA SR Legacy 169704');
  });

  it('replace without known grams sends the item to review instead of guessing', () => {
    const fixed = applyHotfixToItem(
      item({ normalizedGrams: null }),
      rules([{ action: 'replace', recordMatch: 'rice cake', replacement: { kcal: 387, proteinG: 8, carbsG: 81, fatG: 3 } }]),
    );
    expect(fixed.confidence_label).toBe('Needs Review');
    expect(fixed.calories).toBe(380);
  });

  it('id: rules pin one exact record', () => {
    const rule = rules([{ action: 'review', recordMatch: 'id:fdc-123' }]);
    expect(applyHotfixToItem(item({ sourceId: 'fdc-123' }), rule).confidence_label).toBe('Needs Review');
    const other = item({ sourceId: 'fdc-999' });
    expect(applyHotfixToItem(other, rule)).toBe(other);
  });

  it('no rules is a no-op that keeps identity', () => {
    const meal = { items: [item()], totals: { calories: 380, protein: 8, carbs: 80, fat: 3, fiber: 0, sugar: 0, sodium: 0 } };
    expect(applyHotfixesToMeal(meal, [])).toBe(meal);
  });

  it('meal totals follow replaced numbers', () => {
    const meal = { items: [item({ food_name: 'Brown rice, cooked' })], totals: { calories: 380, protein: 8, carbs: 80, fat: 3, fiber: 1, sugar: 0, sodium: 5 } };
    const fixed = applyHotfixesToMeal(meal, rules([{ action: 'replace', recordMatch: 'brown rice', replacement: { kcal: 123, proteinG: 2.7, carbsG: 25.6, fatG: 1 } }]));
    expect(fixed.totals!.calories).toBe(240);
    expect(fixed.totals!.sodium).toBe(5);
  });

  it('covers the pending meal and follow-up items too', () => {
    const blocked = item();
    const response = {
      meal: { items: [blocked], totals: { calories: 380, protein: 8, carbs: 80, fat: 3, fiber: 0, sugar: 0, sodium: 0 } },
      next_state: { currentMealItems: [blocked], pendingMeal: { items: [blocked] } },
    };
    const fixed = applyHotfixesToAssistant(response, rules([{ action: 'block', recordMatch: 'puffed brown rice' }]));
    expect(fixed.meal.items[0]!.confidence_label).toBe('Needs Review');
    expect(fixed.next_state.currentMealItems![0]!.confidence_label).toBe('Needs Review');
    expect(fixed.next_state.pendingMeal!.items![0]!.confidence_label).toBe('Needs Review');
  });
});

describe('search results', () => {
  it('drops a blocked record for the reported query only', () => {
    const rule = rules([{ action: 'block', recordMatch: 'white bread', queryMatch: 'white claw' }]);
    expect(applyHotfixesToSearch([result()], rule, 'white claw')).toEqual([]);
    expect(applyHotfixesToSearch([result()], rule, 'white bread')).toHaveLength(1);
  });

  it('barcode keeps a blocked product but flags it', () => {
    const [flagged] = applyHotfixesToSearch([result()], rules([{ action: 'block', recordMatch: 'white bread' }]), '0123', { dropBlocked: false });
    expect(flagged!.needsReview).toBe(true);
    expect(flagged!.reason).toBe(blockedReason);
  });

  it('replace rescales a gram serving', () => {
    const [fixed] = applyHotfixesToSearch([result()], rules([{ action: 'replace', recordMatch: 'white bread', replacement: { kcal: 270, proteinG: 9, carbsG: 49, fatG: 3.3 } }]), 'bread');
    expect(fixed!.calories).toBe(76);
    expect(fixed!.sourceName).toBe('MacroMesh correction');
  });

  it('matches brand plus name', () => {
    const rule = rules([{ action: 'block', recordMatch: 'jersey mike', queryMatch: 'mike and ike' }]);
    expect(applyHotfixesToSearch([result({ name: 'Turkey sub', restaurant: "Jersey Mike's" })], rule, 'mike and ikes')).toEqual([]);
  });
});

describe('every food route applies the fix table', () => {
  it.each([
    'app/api/food-search/route.ts',
    'app/api/meal-assistant/route.ts',
    'app/api/ai/parse-meal/route.ts',
    'app/api/barcode-lookup/route.ts',
    'app/api/menu-scan/route.ts',
  ])('%s', (path) => {
    const source = readFileSync(path, 'utf8');
    expect(source).toMatch(/loadFoodHotfixes\(\)/);
  });
});
