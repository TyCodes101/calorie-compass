import { describe, expect, it, vi } from 'vitest';

import { runMealAssistant } from '@/lib/ai/runMealAssistant';
import { buildQaContext, buildQaState, createQaItem } from '../utils/assistantQaHarness';

const mockItem = (food_name: string, unit: string, calories: number) => createQaItem({
  food_name, unit, calories, quantity: 1,
});

const cases = [
  { id: 'c065', input: 'a lot of popcorn', name: /popcorn/i, calories: 300, label: 'Estimated' },
  { id: 'c079', input: 'a mini snickers', name: /snickers minis/i, calories: 43.33, label: 'Estimated' },
  { id: 'c110', input: 'chikfila nugs 12 count', name: /chick-fil-a nuggets 12 count/i, calories: 380, label: 'Verified' },
  { id: 'c116', input: 'brekfast burito w bacon', name: /breakfast burrito with bacon/i, calories: 480, label: 'Estimated' },
  {
    id: 'c152', input: 'quest cookies and cream', history: 'a protein bar',
    previous: mockItem('Protein Bar', 'bar', 200), name: /quest cookies & cream protein bar/i, calories: 190, label: 'Verified',
  },
  {
    id: 'c158', input: 'the chocolate shake', history: 'premier protein',
    previous: mockItem('Protein Shake', 'bottle', 150), name: /premier protein chocolate shake/i, calories: 160, label: 'Verified',
  },
  {
    id: 'c164', input: 'the elite one', history: 'core power',
    previous: mockItem('Fairlife Core Power 26g Protein Shake', 'bottle', 170),
    name: /fairlife core power elite 42g/i, calories: 230, label: 'Verified',
  },
] as const;

describe('December 5 PR #95 preview chat failures', () => {
  it.each(cases)('replays $id: $input', async (fixture) => {
    const classify = vi.fn(async () => { throw new Error('Explicit identity needs no model'); });
    const resolveItemNutrition = vi.fn(async () => null);
    const result = await runMealAssistant({
      message: fixture.input,
      state: buildQaState('previous' in fixture ? {
        previousUserMessage: fixture.history,
        currentMealItems: [fixture.previous],
      } : {}),
      context: buildQaContext(),
    }, { classify, resolveItemNutrition, generateAssistantReply: async () => null });

    expect(result.should_ask_clarification).toBe(false);
    expect(result.meal.items).toHaveLength(1);
    expect(result.meal.items[0]).toMatchObject({
      food_name: expect.stringMatching(fixture.name),
      calories: fixture.calories,
      confidence_label: fixture.label,
    });
    expect(result.next_state.currentMealItems).toEqual(result.meal.items);
    expect(resolveItemNutrition).not.toHaveBeenCalled();
    expect(classify).not.toHaveBeenCalled();
  });

  it('does not reinterpret grilled nuggets as breaded or a multi-item meal as a single food', async () => {
    const { resolveExplicitMeal } = await import('@/lib/nutrition/trust/explicitMeal');
    expect(resolveExplicitMeal('chikfila grilled nugs 12 count', buildQaState())).toBeNull();
    expect(resolveExplicitMeal('a mini snickers and a banana', buildQaState())).toBeNull();
    expect(resolveExplicitMeal('the elite one', buildQaState())).toBeNull();
  });

  it.each([
    ['orange chicken plate with fried rice from panda', '', [
      ['Panda Express Orange Chicken', 560, 'Verified'],
      ['Panda Express Fried Rice', 610, 'Verified'],
    ]],
    ['panda express orange chicken and chow mein', '', [
      ['Panda Express Orange Chicken', 560, 'Verified'],
      ['Panda Express Chow Mein', 520, 'Verified'],
    ]],
    ['fish and chips at a pub', '', [
      ['Battered Fried Fish', 550, 'Estimated'],
      ['Chips (French Fries)', 450, 'Estimated'],
    ]],
    ['fish and chips', '', [
      ['Battered Fried Fish', 450, 'Estimated'],
      ['Chips (French Fries)', 350, 'Estimated'],
    ]],
    ['chik fil a sandwhich and waffle fries', '', [
      ['Chick-fil-A Chicken Sandwich', 420, 'Verified'],
      ['Chick-fil-A Waffle Fries', 420, 'Verified'],
    ]],
    ['about 2 cups with meat sauce', 'pasta', [
      ['Pasta with Meat Sauce', 600, 'Estimated'],
    ]],
  ] as const)('replays the later preview case %s', async (message, previous, expected) => {
    const classify = vi.fn(async () => { throw new Error('Explicit identity needs no model'); });
    const state = buildQaState(previous ? {
      previousUserMessage: previous,
      currentMealItems: [mockItem('Pasta', 'cup', 220)],
      pendingClarification: 'How much pasta?',
    } : {});
    const response = await runMealAssistant({ message, state, context: buildQaContext() }, {
      classify,
      resolveItemNutrition: async () => null,
      generateAssistantReply: async () => null,
    });
    expect(response.meal.items.map((item) => [item.food_name, item.calories, item.confidence_label])).toEqual(expected);
    expect(response.next_state.currentMealItems).toEqual(response.meal.items);
    expect(classify).not.toHaveBeenCalled();
  });
});
