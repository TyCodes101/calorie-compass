import { describe, expect, it, vi } from 'vitest';

import { expandFoodEmoji, invalidAmountQuestion } from '@/lib/ai/messageAmounts';
import { runMealAssistant } from '@/lib/ai/runMealAssistant';
import type { MealAssistantState } from '@/lib/ai/mealAssistantSchema';

function buildState(overrides?: Partial<MealAssistantState>): MealAssistantState {
  return {
    currentMealItems: [],
    pendingMeal: null,
    pendingClarification: null,
    lastAssistantQuestion: null,
    userCorrections: [],
    saved: false,
    mealType: 'lunch',
    userName: null,
    currentMealText: null,
    confidenceScore: 0.82,
    sourceReusableMealId: null,
    editingMealId: null,
    ...overrides,
  };
}

describe('expandFoodEmoji', () => {
  it.each([
    ['🍕🍕', '2 slices of pizza'],
    ['i had 🍕🍕 and a 🥤', 'i had 2 slices of pizza and 1 soda'],
    ['3 🥚', '3 eggs'],
    ['🌮 x2', '2 tacos'],
    ['🍌', '1 banana'],
    ['☕️ with milk', '1 cup of coffee with milk'],
    ['🍔🍟', '1 hamburger and 1 serving of french fries'],
  ])('reads %s as %s', (message, expected) => {
    expect(expandFoodEmoji(message)).toBe(expected);
  });

  it('leaves text without food emoji alone', () => {
    expect(expandFoodEmoji('2 slices of pizza')).toBe('2 slices of pizza');
    expect(expandFoodEmoji('pizza 😋')).toBe('pizza 😋');
  });
});

describe('invalidAmountQuestion', () => {
  it.each([
    ['-3 eggs', "I can't log a negative amount. Did you mean 3 eggs?"],
    ['ate -2 slices of pizza and fries', "I can't log a negative amount. Did you mean 2 slices of pizza?"],
    ['0 eggs', "I can't log zero eggs. How much did you have?"],
    ['had zero cookies', "I can't log zero cookies. How much did you have?"],
  ])('asks about %s', (message, question) => {
    expect(invalidAmountQuestion(message)).toBe(question);
  });

  it.each(['3 eggs', '2-3 eggs', '2 - 3 eggs', 'coke zero', 'zero sugar coke', '0% greek yogurt', '0 calorie drink', '0g sugar yogurt', 'sugar-free gum', 'add a Coke Zero and save it', 'zero calorie monster'])(
    'accepts %s',
    (message) => {
      expect(invalidAmountQuestion(message)).toBeNull();
    },
  );
});

describe('meal assistant amount handling', () => {
  it('asks instead of logging a negative amount', async () => {
    const classify = vi.fn();
    const resolveItemNutrition = vi.fn();
    const response = await runMealAssistant(
      { message: '-3 eggs', state: buildState() },
      { classify, resolveItemNutrition, generateAssistantReply: async () => null },
    );

    expect(response.should_ask_clarification).toBe(true);
    expect(response.meal.items).toEqual([]);
    expect(response.assistant_reply).toContain('Did you mean 3 eggs?');
    expect(classify).not.toHaveBeenCalled();
    expect(resolveItemNutrition).not.toHaveBeenCalled();
  });

  it('logs 🍕🍕 as two slices of pizza', async () => {
    const response = await runMealAssistant(
      { message: '🍕🍕', state: buildState() },
      { generateAssistantReply: async () => null },
    );

    expect(response.meal.items).toHaveLength(1);
    expect(response.meal.items[0].food_name.toLowerCase()).toContain('pizza');
    expect(response.meal.items[0]).toMatchObject({ quantity: 2 });
  });
});

describe('food shorthand', () => {
  it('expands unambiguous food abbreviations as whole words', async () => {
    const { expandFoodShorthand } = await import('@/lib/ai/messageAmounts');
    expect(expandFoodShorthand('oj')).toBe('orange juice');
    expect(expandFoodShorthand('big glass of OJ and toast')).toBe('big glass of orange juice and toast');
    expect(expandFoodShorthand('pb&j')).toBe('peanut butter and jelly sandwich');
    expect(expandFoodShorthand('pbj on wheat')).toBe('peanut butter and jelly sandwich on wheat');
    expect(expandFoodShorthand('mojo pork')).toBe('mojo pork');
  });
});

describe('bare product names', () => {
  it('says what a brand-only message is, so the parser logs it instead of asking', async () => {
    const { expandFoodShorthand } = await import('@/lib/ai/messageAmounts');
    expect(expandFoodShorthand('celsius')).toBe('1 can of Celsius Energy Drink');
    expect(expandFoodShorthand('ensure max protein')).toBe('1 bottle of Ensure Max Protein Shake');
    expect(expandFoodShorthand('a celsius')).toBe('1 can of Celsius Energy Drink');
    expect(expandFoodShorthand('celsius and a banana')).toBe('celsius and a banana');
    expect(expandFoodShorthand('chicken and rice')).toBe('chicken and rice');
  });

  it('leaves a negative amount for the invalid-amount question', async () => {
    const { expandFoodShorthand } = await import('@/lib/ai/messageAmounts');
    expect(expandFoodShorthand('-1 celsius')).toBe('-1 celsius');
    expect(expandFoodShorthand('- 1 ensure max protein')).toBe('- 1 ensure max protein');
  });
});
