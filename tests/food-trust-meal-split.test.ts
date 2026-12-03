import { describe, expect, it } from 'vitest';
import { normalizeParsedMealResponse } from '@/lib/ai/normalize';
import type { ParsedFoodItem } from '@/lib/ai/types';
import { auditMealCoverage } from '@/lib/nutrition/trust/mealCoverage';

function item(name: string, overrides: Partial<ParsedFoodItem> = {}): ParsedFoodItem {
  return normalizeParsedMealResponse({
    needs_clarification: false, clarifying_question: null, meal_type: 'lunch', confidence_score: 0.9,
    items: [{ food_name: name, quantity: 1, unit: 'serving', calories: 250, protein: 15, carbs: 30, fat: 8,
      fiber: 2, sugar: 3, sodium: 200, confidence_label: 'Matched', is_trusted: true, ...overrides }],
  }).items[0]!;
}

describe('assistant food split, modifier, drop and hallucination guard', () => {
  it.each([
    ['eggs and toast', [item('Eggs'), item('Toast')]],
    ['2 eggs, 2 toast with butter, OJ', [item('Eggs'), item('Toast with butter'), item('Orange juice')]],
    ['coffee with milk and sugar', [item('Coffee with milk and sugar')]],
    ['cereal with milk', [item('Cereal with milk')]],
    ['PB&J', [item('Peanut butter and jelly sandwich')]],
    ['BLT', [item('BLT sandwich')]],
    ['burger and fries', [item('Burger'), item('French fries')]],
    ['5 slices of pizza', [item('slices of pizza')]],
  ])('[SPLIT] covers every requested food in %s', (query, items) => {
    const result = auditMealCoverage(query, items);
    expect(result.items).toHaveLength(items.length);
    expect(result.clarification).toBeNull();
    expect(result.violations.some(({ code }) => code === 'DROP')).toBe(false);
  });

  it.each([
    ['burger and fries', [item('Burger')], 'fries'],
    ['eggs and toast', [item('Eggs')], 'toast'],
    ['coffee with milk and sugar', [item('Coffee with milk')], 'sugar'],
    ['chicken rice and broccoli', [item('Chicken and rice')], 'broccoli'],
  ])('[DROP] adds a review placeholder for a missing item in %s', (query, items, missing) => {
    const result = auditMealCoverage(query, items);
    expect(result.clarification).toBeNull();
    expect(result.missingTerms).toContain(missing);
    expect(result.violations.map(({ code }) => code)).toContain('DROP');
    const placeholder = result.items.find((candidate) => candidate.food_name === missing);
    expect(placeholder?.confidence_label).toBe('Needs Review');
    expect(placeholder?.calories).toBe(0);
  });

  it('[HALLUC] removes a ranch dressing item that the user did not request', () => {
    const result = auditMealCoverage('salad', [item('Garden salad with ranch dressing')]);
    expect(result.items).toHaveLength(1);
    expect(result.items[0]?.food_name).toBe('salad');
    expect(result.items[0]?.calories).toBe(0);
    expect(result.items[0]?.trust_violations).toContain('DROP');
    expect(result.violations.map(({ code }) => code)).toContain('HALLUC');
    expect(result.clarification).toBeTruthy();
  });

  it('[MOD] leaves out a negated ingredient and asks what to log', () => {
    const result = auditMealCoverage('burger no cheese', [item('Cheeseburger with cheese')]);
    expect(result.items).toHaveLength(1);
    expect(result.items[0]?.food_name).toBe('burger');
    expect(result.items[0]?.calories).toBe(0);
    expect(result.violations.map(({ code }) => code)).toContain('MOD');
    expect(result.clarification).toMatch(/skip/i);
  });

  it.each([
    ['extra chicken burrito bowl', 'Chicken burrito bowl'],
    ['double cheeseburger', 'Single cheeseburger'],
    ['light mayo on sandwich', 'Sandwich with mayonnaise'],
    ['salad, dressing on the side, used half', 'Salad with dressing'],
  ])('[MOD] flags an unconfirmed modifier in %s', (query, foodName) => {
    const result = auditMealCoverage(query, [item(foodName)]);
    expect(result.items[0]?.confidence_label).toBe('Needs Review');
    expect(result.items[0]?.trust_violations).toContain('MOD');
    expect(result.violations.map(({ code }) => code)).toContain('MOD');
  });

  it('preserves a complete restaurant meal with its named components', () => {
    const result = auditMealCoverage('Chipotle bowl with white rice chicken cheese corn salsa lettuce', [
      item('Chipotle bowl with white rice chicken cheese corn salsa lettuce', { source_type: 'OFFICIAL_RESTAURANT', source_name: 'Chipotle menu' }),
    ]);
    expect(result.items).toHaveLength(1);
    expect(result.clarification).toBeNull();
    expect(result.violations).toHaveLength(0);
  });
});
