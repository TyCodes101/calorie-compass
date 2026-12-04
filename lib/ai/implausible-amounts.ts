import type { ParsedFoodItem } from '@/lib/ai/types';
import type { MealAssistantResponse } from '@/lib/ai/mealAssistantSchema';

/** One food above this many calories is almost always a typo or a joke ("10,000 eggs"), not a real meal. */
export const IMPLAUSIBLE_ITEM_CALORIES = 10_000;
/** A whole holiday dinner with dessert and wine is about 5,000. */
export const IMPLAUSIBLE_MEAL_CALORIES = 15_000;

function isImplausibleItem(item: ParsedFoodItem) {
  return Number(item.calories) > IMPLAUSIBLE_ITEM_CALORIES;
}

function flagItems(items: ParsedFoodItem[], flagAll: boolean) {
  return items.map((item) => (flagAll || isImplausibleItem(item)
    ? { ...item, review_status: 'required' as const, confidence_label: 'Needs Review' as const, is_trusted: false }
    : item));
}

function formatCalories(value: number) {
  return Math.round(value).toLocaleString('en-US');
}

/**
 * The assistant used to put "10000 eggs" (8.6 million calories) on the review card as if it were normal, ready to
 * save. When an amount is far past anything a person eats in one sitting, mark it for review and ask the person to
 * check the amount. Nothing is changed or dropped: they may really mean it, and they can still save.
 */
export function flagImplausibleAmounts(response: MealAssistantResponse): MealAssistantResponse {
  const items = response.meal?.items ?? [];
  if (!items.length) return response;
  const total = Number(response.meal.totals?.calories ?? 0);
  const itemFlag = items.some(isImplausibleItem);
  const mealFlag = total > IMPLAUSIBLE_MEAL_CALORIES;
  if (!itemFlag && !mealFlag) return response;

  const flagAll = !itemFlag && mealFlag;
  const target = itemFlag
    ? items.reduce((largest, item) => (Number(item.calories) > Number(largest.calories) ? item : largest))
    : null;
  const reply = target
    ? `That comes to ${formatCalories(total)} calories, with ${formatCalories(Number(target.calories))} from ${target.food_name}. Check the amount before you save.`
    : `That comes to ${formatCalories(total)} calories for one meal. Check the amounts before you save.`;

  const nextState = response.next_state;
  return {
    ...response,
    assistant_reply: reply,
    meal: { ...response.meal, items: flagItems(items, flagAll) },
    next_state: {
      ...nextState,
      lastAssistantReply: reply,
      currentMealItems: flagItems(nextState.currentMealItems ?? [], flagAll),
      ...(nextState.pendingMeal
        ? { pendingMeal: { ...nextState.pendingMeal, items: flagItems(nextState.pendingMeal.items ?? [], flagAll) } }
        : {}),
    },
  };
}
