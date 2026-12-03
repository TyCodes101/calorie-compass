import { describe, expect, it } from 'vitest';
import { normalizeParsedMealResponse } from '@/lib/ai/normalize';
import type { ParsedFoodItem } from '@/lib/ai/types';
import { buildFoodIntentSpec } from '@/lib/nutrition/trust/intentSpec';
import { checkUnitAndBasis, parseFoodQuantity } from '@/lib/nutrition/trust/unitGate';

function item(overrides: Partial<ParsedFoodItem> = {}): ParsedFoodItem {
  return normalizeParsedMealResponse({
    needs_clarification: false, clarifying_question: null, meal_type: 'snack', confidence_score: 0.9,
    items: [{
      food_name: 'Almonds', quantity: 1, unit: 'serving', calories: 164, protein: 6, carbs: 6, fat: 14,
      fiber: 3, sugar: 1, sodium: 0, normalizedGrams: 28, userQuantity: 1, userUnit: 'serving',
      nutrition_basis: { type: 'per_serving', provider_quantity: 1, provider_unit: 'serving', provider_weight_grams: 28, scale_factor: 1,
        base_nutrition: { calories: 164, protein: 6, carbs: 6, fat: 14, fiber: 3, sugar: 1, sodium: 0 } },
      ...overrides,
    }],
  }).items[0]!;
}

describe('food trust unit, quantity, and basis gate', () => {
  it.each([
    'Cup Noodles', '2 Cup Noodles', "Reese's Peanut Butter Cups 2", 'Cup of Joe', 'Big Mac', 'Quarter Pounder',
    'Whopper Jr', 'Subway Footlong', 'Half & Half 2 tbsp', 'Fun Size candy', 'Snack Pack pudding',
    'Guinness pint', 'Pop-Tarts', 'restaurant Power Bowl', 'Slice brand pizza', 'muffin cups',
  ])('[UNIT] recognizes product name before unit parsing: %s', (query) => {
    const parsed = parseFoodQuantity(query);
    expect(parsed.isProductName).toBe(true);
    expect(parsed.unit).toBeNull();
    expect(checkUnitAndBasis(buildFoodIntentSpec(query), item(), query).some(({ code }) => code === 'UNIT')).toBe(false);
  });

  it('[UNIT] treats pint as a product only in beer brand context', () => {
    expect(parseFoodQuantity('Guinness pint').isProductName).toBe(true);
    expect(parseFoodQuantity('a pint of orange juice').isProductName).toBe(false);
  });

  it.each([
    ['half a bagel', 0.5, false], ['½ bagel', 0.5, false], ['0.5 bagel', 0.5, false],
    ['a couple of cookies', 2, false], ['a dozen wings', 12, false], ['1 1/2 cups rice', 1.5, false],
    ['one and a half cups rice', 1.5, false], ['2-3 eggs', 2.5, true], ['a few almonds', 3, true],
    ['3.5 oz chicken', 3.5, false], ['100g chicken', 100, false], ['1/2 cup oats', 0.5, false],
  ])('[QTY] parses %s', (query, quantity, review) => {
    const parsed = parseFoodQuantity(query);
    expect(parsed.quantity).toBe(quantity);
    expect(parsed.requiresReview).toBe(review);
  });

  it('[UNIT] interprets ounces as fluid for beverages and weight for solids', () => {
    expect(parseFoodQuantity('16 oz latte').unit).toBe('fl oz');
    expect(parseFoodQuantity('16 oz steak').unit).toBe('oz');
    expect(checkUnitAndBasis(buildFoodIntentSpec('16 oz latte'), item({ unit: 'oz', userUnit: 'oz' }), '16 oz latte').map(({ code }) => code)).toContain('UNIT');
  });

  it.each([
    ['a bowl of cereal', 'unsupported_household_portion'],
    ['a plate of rice', 'unsupported_household_portion'],
    ['a scoop of ice cream', 'unsupported_household_portion'],
    ['some chicken', 'unsupported_household_portion'],
    ['a bit of butter', 'unsupported_household_portion'],
  ])('[UNIT] flags unsupported household measure: %s', (query, reason) => {
    const ungrounded = item({ normalizedGrams: null, nutrition_basis: null });
    expect(checkUnitAndBasis(buildFoodIntentSpec(query), ungrounded, query).map(({ reason: code }) => code)).toContain(reason);
  });

  it('accepts a source-supported household portion and documented default patterns', () => {
    const supported = item({ quantity: 1, unit: 'handful', userUnit: 'handful' });
    expect(checkUnitAndBasis(buildFoodIntentSpec('a handful of almonds'), supported, 'a handful of almonds').some(({ code }) => code === 'UNIT')).toBe(false);
    expect(parseFoodQuantity('a handful of almonds').unit).toBe('handful');
    const defaultOnly = item({ normalizedGrams: null, nutrition_basis: null });
    expect(checkUnitAndBasis(buildFoodIntentSpec('a handful of almonds'), defaultOnly, 'a handful of almonds').map(({ reason }) => reason)).toContain('documented_default_needs_visible_portion');
  });

  it('[BASIS] detects nutrition totals that do not equal source nutrition times scale factor', () => {
    const inconsistent = item({ calories: 300 });
    expect(checkUnitAndBasis(buildFoodIntentSpec('almonds'), inconsistent, 'almonds').map(({ reason }) => reason)).toContain('nutrition_basis_total_mismatch');
    const consistent = item();
    expect(checkUnitAndBasis(buildFoodIntentSpec('almonds'), consistent, 'almonds').some(({ code }) => code === 'BASIS')).toBe(false);
  });
});
