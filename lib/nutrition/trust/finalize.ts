import type { ParsedFoodItem } from '@/lib/ai/types';
import type { FoodSearchResult } from '@/lib/food-search';
import type { MealAssistantResponse } from '@/lib/ai/mealAssistantSchema';
import { sumNutrition } from '@/lib/nutrition';
import { hasImpossibleMacros, macroKcal } from '@/lib/nutrition/trust/macroCheck';
import { guardAbsurdAmount } from '@/lib/nutrition/trust/absurdityGuard';

/**
 * The last check before food leaves the server, on every route that returns it. It can only demote
 * a label or add a reason, never promote one:
 * - numbers that can't come from their own macros are never Verified or Matched;
 * - an AI estimate is always labeled Estimated;
 * - a search row flagged for review never carries a match-style badge;
 * - an amount nobody said (over 3,000 kcal, 2,000 g or 24 servings) goes back to one serving, Needs Review.
 */
const impossibleReason = "These label numbers don't add up. Check them before saving.";
const estimateLabels = new Set(['ai_estimate', 'generic_estimate']);
const personalLabels = new Set(['Custom', 'Recent', 'Favorite']);

type LabeledItem = Pick<ParsedFoodItem, 'calories' | 'protein' | 'carbs' | 'fat' | 'confidence_label' | 'source_type' | 'match_type' | 'review_status' | 'notes'>
  & Partial<Pick<ParsedFoodItem, 'fiber' | 'sugar' | 'sodium' | 'nutrition_basis' | 'is_trusted'>>;

export function finalizeFoodItem<T extends LabeledItem>(input: T, said?: string | null): T {
  const item = guardAbsurdAmount(input, said);
  if (item !== input) return item;
  const isEstimate = item.source_type === 'AI_ESTIMATE' || estimateLabels.has(item.match_type ?? '');
  if (isEstimate && hasImpossibleMacros(item)) {
    return {
      ...item,
      calories: Math.ceil(macroKcal(item)),
      confidence_label: 'Needs Review',
      review_status: 'required',
      is_trusted: false,
      nutrition_basis: undefined,
      notes: [item.notes, 'Recalculated this estimate because the original calories did not add up.'].filter(Boolean).join(' '),
    };
  }
  if (isEstimate && item.confidence_label !== 'Estimated' && item.confidence_label !== 'Needs Review') {
    return { ...item, confidence_label: 'Estimated' };
  }
  if (!isEstimate && (item.confidence_label === 'Verified' || item.confidence_label === 'Matched') && hasImpossibleMacros(item)) {
    return {
      ...item,
      confidence_label: 'Needs Review',
      review_status: 'required',
      is_trusted: false,
      notes: [item.notes, impossibleReason].filter(Boolean).join(' '),
    };
  }
  return item;
}

export function finalizeMealResponse<T extends { items: LabeledItem[]; totals?: ReturnType<typeof sumNutrition> }>(meal: T, said?: string | null): T {
  const items = meal.items.map((item) => finalizeFoodItem(item, said));
  const changedEnergy = items.some((item, index) => item.calories !== meal.items[index].calories);
  return { ...meal, items, ...(meal.totals && changedEnergy ? { totals: sumNutrition(items) } : {}) };
}

export function finalizeAssistantResponse<T extends Pick<MealAssistantResponse, 'meal' | 'next_state'>>(response: T, said?: string | null): T {
  const state = response.next_state;
  return {
    ...response,
    meal: finalizeMealResponse(response.meal, said),
    next_state: {
      ...state,
      currentMealItems: state.currentMealItems?.map((item) => finalizeFoodItem(item, said)),
      pendingMeal: state.pendingMeal ? finalizeMealResponse(state.pendingMeal, said) : state.pendingMeal,
    },
  };
}

export function finalizeSearchResults(results: FoodSearchResult[]): FoodSearchResult[] {
  return results.flatMap((result) => {
    const original = result.items ?? [];
    const items = original.map((item) => finalizeFoodItem(item));
    const demoted = items.some((item, index) => item !== original[index]);
    const impossible = items.length ? items.some(hasImpossibleMacros)
      : typeof result.calories === 'number' && hasImpossibleMacros(result);
    if (impossible) return [];
    const needsReview = result.needsReview || demoted;
    // A row flagged for review is shown as Estimated: people read the badge, not the flag, so
    // "Database match" or any Verified badge on a row we aren't sure of reads as a match.
    // The person's own foods (Custom, Recent, Favorite) keep their label.
    const sourceLabel = result.estimated ? 'Estimated' as const
      : needsReview && !personalLabels.has(result.sourceLabel) ? 'Estimated' as const : result.sourceLabel;
    const changedEnergy = items.some((item, index) => item.calories !== original[index].calories);
    if (!demoted && sourceLabel === result.sourceLabel) return result;
    return {
      ...result,
      sourceLabel,
      items,
      calories: changedEnergy ? Math.round(sumNutrition(items).calories) : result.calories,
      needsReview,
      reason: result.reason ?? items.find((item) => item.review_status === 'required')?.notes ?? null,
    };
  });
}

/**
 * `said` is the person's own words (this message and earlier user turns), the only text that can
 * allow a large amount.
 * Runs only the absurdity guard over everything a meal-assistant reply carries (the meal, the
 * pending meal and the items kept for follow-ups), before the implausible-amount check writes its reply.
 */
export function guardAssistantAmounts<T extends Pick<MealAssistantResponse, 'meal' | 'next_state'>>(response: T, said?: string | null): T {
  const items = response.meal.items.map((item) => guardAbsurdAmount(item, said));
  if (items.every((item, index) => item === response.meal.items[index])) return response;
  const state = response.next_state;
  const pendingItems = state.pendingMeal?.items?.map((item) => guardAbsurdAmount(item, said));
  return {
    ...response,
    meal: { ...response.meal, items, totals: sumNutrition(items) },
    next_state: {
      ...state,
      currentMealItems: state.currentMealItems?.map((item) => guardAbsurdAmount(item, said)),
      pendingMeal: state.pendingMeal && pendingItems ? { ...state.pendingMeal, items: pendingItems, totals: sumNutrition(pendingItems) } : state.pendingMeal,
    },
  };
}
