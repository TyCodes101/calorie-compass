import type { ParsedFoodItem } from '@/lib/ai/types';
import type { FoodSearchResult } from '@/lib/food-search';
import { hasImpossibleMacros, macroKcal } from '@/lib/nutrition/trust/macroCheck';
import { absurdityOf, guardAbsurdAmount } from '@/lib/nutrition/trust/absurdityGuard';
import { isReferenceChecked, referenceRangeMiss, referenceReason } from '@/lib/nutrition/trust/referenceRanges';

/**
 * The last check before food leaves the server, on every route that returns it. It can only demote
 * a label or add a reason, never promote one:
 * - numbers that can't come from their own macros are never Verified or Matched;
 * - an AI estimate is always labeled Estimated;
 * - an amount nobody said (over 3,000 kcal, 2,000 g or 24 servings) goes back to one serving, Needs Review;
 * - a plainly named food whose numbers fall outside its category's range ("coffee" at 400 kcal per
 *   100 g, a slice of bread at 5 kcal) is never Verified or Matched.
 */
const impossibleReason = "These label numbers don't add up. Check them before saving.";
const statedAmountReason = "That's far more than one sitting usually holds. Check the amount before saving.";
const estimateLabels = new Set(['ai_estimate', 'generic_estimate']);

type LabeledItem = Pick<ParsedFoodItem, 'calories' | 'protein' | 'carbs' | 'fat' | 'confidence_label' | 'source_type' | 'match_type' | 'review_status' | 'notes'>
  & Partial<Pick<ParsedFoodItem, 'food_name' | 'original_user_text' | 'quantity' | 'unit' | 'matched_query' | 'userTextSpan' | 'normalizedGrams' | 'nutrition_basis' | 'provider_used' | 'source_name' | 'is_trusted' | 'fiber' | 'sugar' | 'sodium'>>;

export function finalizeFoodItem<T extends LabeledItem>(input: T, said?: string | null): T {
  const item = guardAbsurdAmount(input, said);
  if (item !== input) return item;
  // A huge amount the person did type ("600 grams of butter", "50 tbsp peanut butter") keeps its
  // numbers, but is never shown as a confident log: they may have meant something else.
  const amountMiss = isReferenceChecked(item) ? referenceRangeMiss(item, said) : null;
  if (item.confidence_label !== 'Needs Review' && (absurdityOf(item) || amountMiss?.kind === 'amount')) {
    return {
      ...item,
      confidence_label: 'Needs Review',
      review_status: 'required',
      ...(item.is_trusted ? { is_trusted: false } : {}),
      notes: [item.notes, statedAmountReason].filter(Boolean).join(' '),
    };
  }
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
  if ((item.confidence_label === 'Verified' || item.confidence_label === 'Matched') && amountMiss) {
    return {
      ...item,
      confidence_label: 'Needs Review',
      review_status: 'required',
      ...(item.is_trusted ? { is_trusted: false } : {}),
      notes: [item.notes, referenceReason].filter(Boolean).join(' '),
    };
  }
  return item;
}

type Totals = { calories: number; protein: number; carbs: number; fat: number; fiber: number; sugar: number; sodium: number };

function sumTotals(items: Array<LabeledItem & Partial<Pick<ParsedFoodItem, 'fiber' | 'sugar' | 'sodium'>>>): Totals {
  const add = (key: keyof Totals) => Math.round(items.reduce((sum, item) => sum + Number(item[key] ?? 0), 0) * 10) / 10;
  return { calories: Math.round(add('calories')), protein: add('protein'), carbs: add('carbs'), fat: add('fat'), fiber: add('fiber'), sugar: add('sugar'), sodium: Math.round(add('sodium')) };
}

const homemadeCue = /\b(?:home ?made|i made|made (?:it )?at home|my (?:mom|mum|dad|grandma|wife|husband|partner)'?s?|cooked at home)\b/i;
const homemadeReason = 'Homemade, so the recipe and portion are estimated.';

/** A homemade dish's recipe and portion are unknowable, so none of its parts can be Verified or Matched. */
function asHomemade<T extends LabeledItem>(item: T): T {
  if (item.confidence_label !== 'Verified' && item.confidence_label !== 'Matched') return item;
  if (!isReferenceChecked(item)) return item;
  return { ...item, confidence_label: 'Estimated', ...(item.is_trusted ? { is_trusted: false } : {}), notes: [item.notes, homemadeReason].filter(Boolean).join(' ') };
}

/**
 * Homemade is about this meal, not the whole conversation: the item's own words or the current
 * message decide (never an earlier meal's "homemade bread" for today's canned Coke).
 */
function isHomemadeItem(item: LabeledItem, message?: string | null) {
  // The item's own words, or this message ("homemade sourdough with butter": the butter is part of it).
  return [item.userTextSpan, item.original_user_text, message].some((text) => Boolean(text && homemadeCue.test(text)));
}

/** `said` is the person's words (this message and earlier turns); `message` is this message alone. */
function finalizeItemInMeal<T extends LabeledItem>(item: T, said?: string | null, message?: string | null): T {
  return finalizeFoodItem(isHomemadeItem(item, message === undefined ? said : message) ? asHomemade(item) : item, said);
}

type MealItems = { items?: LabeledItem[] | null; totals?: Totals };

function mapMealItems<T extends MealItems>(meal: T, mapItem: (item: LabeledItem) => LabeledItem): T {
  const original = meal.items;
  if (!original?.length) return meal;
  const items = original.map(mapItem);
  if (items.every((item, index) => item === original[index])) return meal;
  const changedEnergy = items.some((item, index) => item.calories !== original[index].calories);
  return { ...meal, items, ...(meal.totals && changedEnergy ? { totals: sumTotals(items) } : {}) };
}

export function finalizeMealResponse<T extends MealItems>(meal: T, said?: string | null, message?: string | null): T {
  return mapMealItems(meal, (item) => finalizeItemInMeal(item, said, message));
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

// Apply the full trust check to both the displayed meal and the items that can later be saved.
export function guardAssistantAmounts<T extends AssistantItems>(response: T, said?: string | null, message?: string | null): T {
  return mapAssistantItems(response, (item) => finalizeItemInMeal(item, said, message));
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
    const totals = sumTotals(items);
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
