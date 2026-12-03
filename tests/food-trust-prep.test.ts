import { describe, expect, it } from 'vitest';

import { normalizeParsedMealResponse } from '@/lib/ai/normalize';
import type { ParsedFoodItem } from '@/lib/ai/types';
import { enforceFoodTrust } from '@/lib/nutrition/trust/firewall';
import { buildFoodIntentSpec } from '@/lib/nutrition/trust/intentSpec';
import { checkPreparation } from '@/lib/nutrition/trust/prepState';

function item(foodName: string, overrides: Partial<ParsedFoodItem> = {}): ParsedFoodItem {
  const calories = overrides.calories ?? 200;
  const protein = overrides.protein ?? 8;
  const carbs = overrides.carbs ?? 35;
  const fat = overrides.fat ?? 4;
  const grams = overrides.normalizedGrams ?? 200;
  return normalizeParsedMealResponse({
    needs_clarification: false,
    clarifying_question: null,
    meal_type: 'lunch',
    confidence_score: 0.9,
    items: [{
      food_name: foodName, quantity: 1, unit: 'serving', calories, protein, carbs, fat,
      fiber: 3, sugar: 2, sodium: 100, normalizedGrams: grams,
      source_type: 'GENERIC_REFERENCE', source_name: 'Frozen prep fixture', is_trusted: true,
      confidence_label: 'Matched', matched_query: null, original_user_text: null,
      nutrition_basis: {
        type: 'per_serving', provider_quantity: 1, provider_unit: 'serving',
        provider_weight_grams: grams, scale_factor: 1,
        base_nutrition: { calories, protein, carbs, fat, fiber: 3, sugar: 2, sodium: 100 },
      },
      ...overrides,
    }],
  }).items[0]!;
}

function guarded(query: string, candidate: ParsedFoodItem) {
  return enforceFoodTrust(normalizeParsedMealResponse({
    needs_clarification: false,
    clarifying_question: null,
    meal_type: 'lunch',
    confidence_score: 0.9,
    items: [candidate],
  }), { userText: query });
}

describe('food trust preparation and state gate', () => {
  it.each([
    ['1 bowl oatmeal', item('Cooked oatmeal', { calories: 158, protein: 6, carbs: 27, fat: 3, normalizedGrams: 234 }), false, ''],
    ['1 bowl oatmeal', item('Dry rolled oats', { calories: 150, protein: 5, carbs: 27, fat: 3, normalizedGrams: 40 }), true, 'oatmeal_is_cooked_not_dry'],
    ['1 cup rice', item('Cooked rice', { calories: 205, protein: 4, carbs: 45, fat: 0, normalizedGrams: 158 }), false, ''],
    ['1 cup rice', item('Dry white rice', { calories: 360, protein: 7, carbs: 80, fat: 1, normalizedGrams: 100 }), true, 'dry_candidate_for_as_eaten_food'],
    ['grilled chicken breast', item('Grilled chicken breast', { calories: 165, protein: 31, carbs: 0, fat: 4, normalizedGrams: 100 }), false, ''],
    ['grilled chicken breast', item('Raw chicken breast', { calories: 120, protein: 23, carbs: 0, fat: 2, normalizedGrams: 100 }), true, 'prep_conflict:grilled:raw'],
    ['fried chicken', item('Grilled chicken', { calories: 165, protein: 31, carbs: 0, fat: 4, normalizedGrams: 100 }), true, 'prep_conflict:fried:grilled'],
    ['fried chicken', item('Chicken breast', { calories: 165, protein: 31, carbs: 0, fat: 4, normalizedGrams: 100 }), false, 'prep_state_unconfirmed:fried'],
    ['cooked chicken breast', item('Grilled chicken breast', { calories: 165, protein: 31, carbs: 0, fat: 4, normalizedGrams: 100 }), false, ''],
    ['raw salmon', item('Cooked salmon', { calories: 206, protein: 22, carbs: 0, fat: 12, normalizedGrams: 100 }), true, 'prep_conflict:raw:cooked'],
  ])('scores prep for %s', (query, candidate, rejected, expectedReason) => {
    const spec = buildFoodIntentSpec(query);
    const violations = checkPreparation(spec, candidate, query);
    const response = guarded(query, candidate);
    expect(violations.some(({ code }) => code === 'PREP')).toBe(Boolean(expectedReason));
    if (expectedReason) expect(violations.map(({ reason }) => reason)).toContain(expectedReason);
    expect(response.needs_clarification).toBe(rejected);
    expect(response.items).toHaveLength(rejected ? 0 : 1);
    if (!rejected) expect(response.items[0]?.confidence_label).toBe(expectedReason ? 'Needs Review' : 'Matched');
  });

  it.each([
    ['½ cup oats', 'Dry rolled oats', 40],
    ['40 g oats', 'Dry rolled oats', 40],
    ['2 oz pasta', 'Dry pasta', 56],
  ])('flags package-style dry measure %s for review', (query, name, grams) => {
    const candidate = item(name, { calories: 150, protein: 5, carbs: 27, fat: 3, normalizedGrams: Number(grams) });
    const response = guarded(query, candidate);
    expect(response.items).toHaveLength(1);
    expect(response.items[0]?.confidence_label).toBe('Needs Review');
    expect(response.items[0]?.trust_violations).toContain('PREP');
    expect(response.items[0]?.review_status).toBe('required');
    expect(response.items[0]?.review_reason).toBeTruthy();
  });

  it('never treats oatmeal as a dry package convention', () => {
    const candidate = item('Dry oats', { calories: 150, protein: 5, carbs: 27, fat: 3, normalizedGrams: 40 });
    const response = guarded('½ cup oatmeal', candidate);
    expect(response.needs_clarification).toBe(true);
    expect(response.items).toHaveLength(0);
  });

  it('uses density evidence when a provider omits the cooked label', () => {
    const cooked = item('Rice', { calories: 205, protein: 4, carbs: 45, fat: 0, normalizedGrams: 158 });
    const dry = item('Rice', { calories: 360, protein: 7, carbs: 80, fat: 1, normalizedGrams: 100 });
    expect(checkPreparation(buildFoodIntentSpec('1 cup rice'), cooked, '1 cup rice')).toEqual([]);
    expect(checkPreparation(buildFoodIntentSpec('1 cup rice'), dry, '1 cup rice').map(({ reason }) => reason)).toContain('assumed_cooked_state_unconfirmed');
  });

  it('does not apply grain preparation rules to named products or prepared restaurant meals', () => {
    expect(checkPreparation(buildFoodIntentSpec('Quaker rice cakes'), item('Quaker Rice Cakes'), 'Quaker rice cakes')).toEqual([]);
    expect(checkPreparation(buildFoodIntentSpec('Cup Noodles'), item('Cup Noodles'), 'Cup Noodles')).toEqual([]);
    expect(checkPreparation(buildFoodIntentSpec('Chipotle bowl with white rice and chicken'), item('Chipotle bowl with white rice and chicken', { source_type: 'OFFICIAL_RESTAURANT', normalizedGrams: null }), 'Chipotle bowl with white rice and chicken')).toEqual([]);
  });
});
