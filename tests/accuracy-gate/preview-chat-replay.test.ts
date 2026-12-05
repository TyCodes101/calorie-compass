import { describe, expect, it, vi } from 'vitest';

import { runMealAssistant } from '@/lib/ai/runMealAssistant';
import { buildQaContext, buildQaState, createQaItem } from '../utils/assistantQaHarness';

const mockItem = (food_name: string, unit: string, calories: number) => createQaItem({
  food_name, unit, calories, quantity: 1,
});

const cases = [
  { id: 'c065', input: 'a lot of popcorn', name: /popcorn/i, calories: 300, label: 'Estimated' },
  { id: 'c079', input: 'a mini snickers', name: /snickers minis/i, calories: 43.33, label: 'Verified' },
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
});
