import type { ParsedFoodItem } from '@/lib/ai/types';
import type { FoodSearchResult } from '@/lib/food-search';
import { guardAbsurdAmount } from '@/lib/nutrition/trust/absurdityGuard';
import { sumNutrition } from '@/lib/nutrition';
import { hasImpossibleMacros, macroKcal } from '@/lib/nutrition/trust/macroCheck';

/**
 * The last check before food leaves the server, on every route that returns it. It can only demote
 * a label or add a reason, never promote one:
 * - numbers that can't come from their own macros are never Verified or Matched;
 * - an AI estimate is always labeled Estimated.
 */
const impossibleReason = "These label numbers don't add up. Check them before saving.";
const estimateLabels = new Set(['ai_estimate', 'generic_estimate']);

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

type MealItems = { items?: LabeledItem[] | null; totals?: ReturnType<typeof sumNutrition> };

function mapMealItems<T extends MealItems>(meal: T, mapItem: (item: LabeledItem) => LabeledItem): T {
  const original = meal.items;
  if (!original?.length) return meal;
  const items = original.map(mapItem);
  if (items.every((item, index) => item === original[index])) return meal;
  const changedEnergy = items.some((item, index) => item.calories !== original[index].calories);
  return { ...meal, items, ...(meal.totals && changedEnergy ? { totals: sumNutrition(items) } : {}) };
}

export function finalizeMealResponse<T extends MealItems>(meal: T, said?: string | null): T {
  return mapMealItems(meal, (item) => finalizeFoodItem(item, said));
}

type AssistantItems = {
  meal: MealItems;
  next_state: { currentMealItems?: LabeledItem[] | null; pendingMeal?: MealItems | null };
};

function mapAssistantItems<T extends AssistantItems>(response: T, mapItem: (item: LabeledItem) => LabeledItem): T {
  const state = response.next_state;
  const meal = mapMealItems(response.meal, mapItem);
  const pendingMeal = state.pendingMeal ? mapMealItems(state.pendingMeal, mapItem) : state.pendingMeal;
  const currentMealItems = state.currentMealItems?.map(mapItem);
  if (meal === response.meal && pendingMeal === state.pendingMeal
    && !currentMealItems?.some((item, index) => item !== state.currentMealItems?.[index])) return response;
  return {
    ...response,
    meal,
    next_state: { ...state, currentMealItems: currentMealItems ?? state.currentMealItems, pendingMeal },
  };
}

// Run before the implausible-amount warning so its text uses the corrected portion.
export function guardAssistantAmounts<T extends AssistantItems>(response: T, said?: string | null): T {
  return mapAssistantItems(response, (item) => guardAbsurdAmount(item, said));
}

export function finalizeAssistantResponse<T extends AssistantItems>(response: T, said?: string | null): T {
  return mapAssistantItems(response, (item) => finalizeFoodItem(item, said));
}

export function finalizeSearchResults(results: FoodSearchResult[]): FoodSearchResult[] {
  return results.flatMap((result) => {
    const original = result.items ?? [];
    const items = original.map((item) => finalizeFoodItem(item));
    const demoted = items.some((item, index) => item !== original[index]);
    if (items.some(hasImpossibleMacros)) return [];

    const [item] = items;
    const [before] = original;
    const changedNutrition = items.some((entry, index) => {
      const prior = original[index]!;
      return entry.calories !== prior.calories || entry.protein !== prior.protein
        || entry.carbs !== prior.carbs || entry.fat !== prior.fat;
    });
    const totals = sumNutrition(items);
    const nutrition = changedNutrition ? {
      calories: Math.round(totals.calories),
      protein: Math.round(totals.protein),
      carbs: Math.round(totals.carbs),
      fat: Math.round(totals.fat),
    } : result;
    if (hasImpossibleMacros({ ...nutrition, fiber: totals.fiber })) return [];

    const serving = items.length === 1 && item && before && (item.quantity !== before.quantity || item.unit !== before.unit)
      ? { servingQuantity: item.quantity, servingUnit: item.unit }
      : {};
    const needsReview = result.needsReview || demoted;
    const sourceLabel = result.estimated || needsReview ? 'Estimated' as const : result.sourceLabel;
    if (!demoted && sourceLabel === result.sourceLabel) return result;
    return {
      ...result,
      ...nutrition,
      ...serving,
      sourceLabel,
      items,
      needsReview,
      reason: result.reason ?? items.find((item) => item.review_status === 'required')?.notes ?? null,
    };
  });
}
