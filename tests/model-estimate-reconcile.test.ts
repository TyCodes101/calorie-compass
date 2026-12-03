import { describe, expect, it, vi } from 'vitest';

import type { MealAssistantItem, MealAssistantModelOutput } from '@/lib/ai/mealAssistantSchema';
import { mapFoodIntelligenceToMealAssistantDecision } from '@/lib/ai/openaiFoodIntelligence';
import { runMealAssistant } from '@/lib/ai/runMealAssistant';
import type { ParsedFoodItem } from '@/lib/ai/types';

import { buildQaContext, buildQaMealResponse, buildQaState, createQaItem } from './utils/assistantQaHarness';

type Estimate = NonNullable<MealAssistantItem['estimate']>;

function decisionFor(items: MealAssistantItem[]): MealAssistantModelOutput {
  return {
    intent: 'new_food_item',
    action: 'add_food',
    assistant_reply: 'Got it.',
    items,
    corrections: [],
    contains_food_to_log: true,
    should_lookup_nutrition: true,
    should_save_meal: false,
    should_ask_clarification: false,
    clarification_question: null,
    confidence: 'high',
  };
}

function item(name: string, quantity: number, unit: string, estimate: Estimate, brand: string | null = null): MealAssistantItem {
  return { name, brand, quantity, unit, modifiers: [], action: 'add', estimate };
}

async function logWith(message: string, items: MealAssistantItem[], records: Record<string, ParsedFoodItem>) {
  const response = await runMealAssistant({
    message,
    state: buildQaState(),
    context: buildQaContext(),
  }, {
    classify: vi.fn(async () => decisionFor(items)),
    resolveItemNutrition: vi.fn(async ({ item: lookup }) => {
      const record = records[lookup.name];
      return record ? buildQaMealResponse([record]) : null;
    }),
    generateAssistantReply: vi.fn(async () => null),
  });
  return response.meal.items;
}

describe('database records are checked against the parser estimate', () => {
  it('rescales a per-100g record to the estimated weight of a glass', async () => {
    const perHundred = {
      ...createQaItem({ food_name: 'Orange juice, 100%, NFS', quantity: 100, unit: 'g', calories: 47, protein: 0.7, carbs: 10.4, fat: 0.2 }),
      nutrition_basis: {
        type: 'per_100g' as const,
        provider_quantity: 100,
        provider_unit: 'g',
        provider_weight_grams: 100,
        scale_factor: 1,
        base_nutrition: { calories: 47, protein: 0.7, carbs: 10.4, fat: 0.2, fiber: 0.2, sugar: 8.4, sodium: 1 },
      },
    };
    const [logged] = await logWith('glass of orange juice', [
      item('orange juice', 1, 'glass', { grams: 248, calories: 112, protein: 1.7, carbs: 26, fat: 0.5 }),
    ], { 'orange juice': perHundred });

    expect(logged.food_name).toMatch(/orange juice/i);
    expect(logged.calories).toBeGreaterThan(105);
    expect(logged.calories).toBeLessThan(125);
    expect(logged.unit).toBe('g');
  });

  it('uses the estimate instead of a record for a different food', async () => {
    const [logged] = await logWith('hard boiled egg', [
      item('hard boiled egg', 1, 'egg', { grams: 50, calories: 78, protein: 6.3, carbs: 0.6, fat: 5.3 }),
    ], { 'hard boiled egg': createQaItem({ food_name: 'Potato, boiled, NFS', quantity: 1, unit: 'cup', calories: 202 }) });

    expect(logged.food_name).toMatch(/egg/i);
    expect(logged.calories).toBe(78);
    expect(logged.confidence_label).toBe('Estimated');
  });

  it('never logs Coke Zero for a regular coke', async () => {
    const [logged] = await logWith('can of coke', [
      item('Coca-Cola', 1, 'can', { grams: 368, calories: 140, protein: 0, carbs: 39, fat: 0 }),
    ], { 'Coca-Cola': createQaItem({ food_name: 'Coke Zero', quantity: 1, unit: 'can', calories: 0 }) });

    expect(logged.food_name).not.toMatch(/zero/i);
    expect(logged.calories).toBe(140);
  });

  it('rejects a record whose calories are far off for the portion', async () => {
    const [logged] = await logWith('2 slices of white bread', [
      item('white bread', 2, 'slice', { grams: 56, calories: 150, protein: 5, carbs: 28, fat: 2 }),
    ], { 'white bread': createQaItem({ food_name: 'Bread, white', quantity: 2, unit: 'slice', calories: 53 }) });

    expect(logged.calories).toBe(150);
    expect(logged.confidence_label).toBe('Estimated');
  });

  it('keeps a record that agrees with the estimate', async () => {
    const [logged] = await logWith('big mac', [
      item('Big Mac', 1, 'burger', { grams: 219, calories: 560, protein: 25, carbs: 45, fat: 30 }, "McDonald's"),
    ], {
      'Big Mac': createQaItem({ food_name: "McDonald's Big Mac", quantity: 1, unit: 'burger', calories: 590, source_type: 'OFFICIAL_RESTAURANT' }),
    });

    expect(logged.food_name).toBe("McDonald's Big Mac");
    expect(logged.calories).toBe(590);
    expect(logged.confidence_label).toBe('Verified');
  });
});

describe('parser clarification policy', () => {
  const base = {
    confidence: 0.6,
    mealContext: { restaurant: null, brand: null, mealName: null, mealType: 'branded' as const },
    userFacingMessage: null,
  };
  const clifBar = {
    rawText: 'clif bar',
    canonicalName: 'Clif Bar',
    restaurant: null,
    brand: 'Clif',
    category: 'snack bar',
    quantity: { amount: 1, unit: 'bar', naturalUnit: 'bar' },
    servingDefault: { amount: 1, unit: 'bar', reason: 'one bar' },
    modifiers: [],
    mustIncludeTerms: ['clif'],
    mustNotMatchTerms: [],
    confidence: 0.7,
    needsClarification: true,
    clarificationQuestion: 'Which flavor?',
  };

  it('logs a named food with an estimate instead of asking about flavor', () => {
    const decision = mapFoodIntelligenceToMealAssistantDecision({
      ...base,
      action: 'ask_clarification',
      ambiguity: { isAmbiguous: true, reason: 'flavor', clarificationQuestion: 'Which flavor?' },
      items: [{ ...clifBar, portionEstimate: { grams: 68, calories: 250, protein: 10, carbs: 44, fat: 5 } }],
    } as never, 'clif bar');

    expect(decision.should_ask_clarification).toBe(false);
    expect(decision.items).toHaveLength(1);
    expect(decision.items[0]?.estimate?.calories).toBe(250);
  });

  it('still asks when an item has no estimate', () => {
    const decision = mapFoodIntelligenceToMealAssistantDecision({
      ...base,
      action: 'ask_clarification',
      ambiguity: { isAmbiguous: true, reason: 'unknown', clarificationQuestion: 'What kind of bowl?' },
      items: [{ ...clifBar, canonicalName: 'bowl', portionEstimate: null }],
    } as never, 'a bowl');

    expect(decision.should_ask_clarification).toBe(true);
    expect(decision.items).toHaveLength(0);
  });
});
