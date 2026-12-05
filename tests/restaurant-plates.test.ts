import { describe, expect, it, vi } from 'vitest';

import type { MealAssistantItem, MealAssistantModelOutput } from '@/lib/ai/mealAssistantSchema';
import { runMealAssistant } from '@/lib/ai/runMealAssistant';
import type { ParsedFoodItem } from '@/lib/ai/types';
import { applyRestaurantPlate } from '@/lib/nutrition/restaurantPlates';

import { buildQaContext, buildQaMealResponse, buildQaState, createQaItem } from './utils/assistantQaHarness';

type Estimate = NonNullable<MealAssistantItem['estimate']>;

function item(name: string, quantity: number, unit: string | null, estimate: Estimate | null, brand: string | null = null): MealAssistantItem {
  return { name, brand, quantity, unit, modifiers: [], action: 'add', estimate };
}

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

const homeFajitas: Estimate = { grams: 350, calories: 600, protein: 45, carbs: 50, fat: 22 };

async function logWith(message: string, items: MealAssistantItem[], records: Record<string, ParsedFoodItem> = {}) {
  const response = await runMealAssistant({ message, state: buildQaState(), context: buildQaContext() }, {
    classify: vi.fn(async () => decisionFor(items)),
    resolveItemNutrition: vi.fn(async ({ item: lookup }) => {
      const record = records[lookup.name];
      return record ? buildQaMealResponse([record]) : null;
    }),
    generateAssistantReply: vi.fn(async () => null),
  });
  return response;
}

describe('restaurant plates', () => {
  it('gives fajitas from a local restaurant a restaurant-size plate', () => {
    const result = applyRestaurantPlate(item('chicken fajitas', 1, 'serving', homeFajitas), 'I had some chicken fajitas from my local mesican place');
    expect(result?.item.estimate?.calories).toBe(1000);
    expect(result?.note).toMatch(/Restaurant portion/);
  });

  it('leaves home cooking, named chains and restaurant-size estimates alone', () => {
    expect(applyRestaurantPlate(item('chicken fajitas', 1, 'serving', homeFajitas), 'chicken fajitas for dinner')).toBeNull();
    expect(applyRestaurantPlate(item('chicken fajitas', 1, 'serving', homeFajitas), 'made fajitas at my place')).toBeNull();
    expect(applyRestaurantPlate(item('chicken fajitas', 1, 'serving', homeFajitas, "Chili's"), "chicken fajitas from chili's restaurant")).toBeNull();
    expect(applyRestaurantPlate(item('chicken fajitas', 1, 'serving', { ...homeFajitas, calories: 1150 }), 'fajitas at a mexican restaurant')).toBeNull();
    expect(applyRestaurantPlate(item('chicken fajitas', 200, 'g', homeFajitas), 'fajitas at a mexican restaurant')).toBeNull();
    expect(applyRestaurantPlate(item('burrito bowl', 1, 'bowl', homeFajitas), 'burrito bowl from a mexican restaurant')).toBeNull();
    expect(applyRestaurantPlate(item('steak fajita bowl', 1, 'serving', homeFajitas), 'steak fajita bowl from a mexican restaurant')).toBeNull();
    expect(applyRestaurantPlate(item('shrimp fajita salad', 1, 'serving', homeFajitas), 'shrimp fajita salad at a mexican restaurant')).toBeNull();
  });

  it('logs the restaurant plate even when the database has a home serving', async () => {
    const response = await logWith('I had some chicken fajitas from my local mexican place', [item('chicken fajitas', 1, 'serving', homeFajitas)], {
      'chicken fajitas': createQaItem({ food_name: 'Chicken Fajitas', quantity: 1, unit: 'serving', calories: 600, protein: 45, carbs: 50, fat: 22 }),
    });
    expect(response.meal.items[0].calories).toBeGreaterThanOrEqual(950);
  });

  it('scales the plate up when they say it was big', async () => {
    const fajitas = createQaItem({ food_name: 'Chicken Fajitas', quantity: 1, unit: 'plate', calories: 1000, protein: 64, carbs: 72, fat: 48 });
    for (const message of ['It was a pretty big playe', 'that was a big plate', 'the portion was huge', 'it was large']) {
      const response = await runMealAssistant({
        message,
        state: buildQaState({ currentMealItems: [fajitas], currentMealText: 'chicken fajitas' }),
        context: buildQaContext(),
      }, {
        classify: vi.fn(async () => { throw new Error(`should not need the model: ${message}`); }),
        resolveItemNutrition: vi.fn(async () => null),
        generateAssistantReply: vi.fn(async () => null),
      });
      expect(response.next_state.currentMealItems[0].calories, message).toBeGreaterThanOrEqual(1250);
    }
  });

  it('leaves the meal alone when they say it was not a big plate', async () => {
    const fajitas = createQaItem({ food_name: 'Chicken Fajitas', quantity: 1, unit: 'plate', calories: 1000 });
    for (const message of ["it wasn't a big plate", 'it was not a large portion']) {
      const response = await runMealAssistant({
        message,
        state: buildQaState({ currentMealItems: [fajitas], currentMealText: 'chicken fajitas' }),
        context: buildQaContext(),
      }, {
        classify: vi.fn(async () => decisionFor([])),
        resolveItemNutrition: vi.fn(async () => null),
        generateAssistantReply: vi.fn(async () => null),
      });
      expect(response.next_state.currentMealItems[0]?.calories ?? 1000, message).toBe(1000);
    }
  });

  it('grows the portion along with its calories', async () => {
    const rice = createQaItem({ food_name: 'White Rice', quantity: 200, unit: 'g', calories: 260 });
    const response = await runMealAssistant({
      message: 'that was a big portion',
      state: buildQaState({ currentMealItems: [rice], currentMealText: 'white rice' }),
      context: buildQaContext(),
    }, {
      classify: vi.fn(async () => decisionFor([])),
      resolveItemNutrition: vi.fn(async () => null),
      generateAssistantReply: vi.fn(async () => null),
    });
    expect(response.next_state.currentMealItems[0]).toMatchObject({ quantity: 260, calories: 338 });
  });

  it('does not treat a Big Mac or large fries as a size change', async () => {
    const fajitas = createQaItem({ food_name: 'Chicken Fajitas', quantity: 1, unit: 'plate', calories: 1000 });
    const response = await runMealAssistant({
      message: 'also a big mac',
      state: buildQaState({ currentMealItems: [fajitas], currentMealText: 'chicken fajitas' }),
      context: buildQaContext(),
    }, {
      classify: vi.fn(async () => decisionFor([item('Big Mac', 1, 'burger', { grams: 219, calories: 590, protein: 25, carbs: 46, fat: 34 }, "McDonald's")])),
      resolveItemNutrition: vi.fn(async () => null),
      generateAssistantReply: vi.fn(async () => null),
    });
    const fajitaAfter = response.next_state.currentMealItems.find((logged) => /fajita/i.test(logged.food_name));
    expect(fajitaAfter?.calories).toBe(1000);
  });
});
