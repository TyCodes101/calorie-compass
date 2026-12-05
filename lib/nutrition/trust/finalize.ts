import type { ParsedFoodItem } from '@/lib/ai/types';
import type { FoodSearchResult } from '@/lib/food-search';
import { hasImpossibleMacros } from '@/lib/nutrition/trust/macroCheck';

/**
 * The last check before food leaves the server, on every route that returns it. It can only demote
 * a label or add a reason, never promote one:
 * - numbers that can't come from their own macros are never Verified or Matched;
 * - an AI estimate is always labeled Estimated.
 */
const impossibleReason = "These label numbers don't add up. Check them before saving.";
const estimateLabels = new Set(['ai_estimate', 'generic_estimate']);

type LabeledItem = Pick<ParsedFoodItem, 'calories' | 'protein' | 'carbs' | 'fat' | 'confidence_label' | 'source_type' | 'match_type' | 'review_status' | 'notes'>;

export function finalizeFoodItem<T extends LabeledItem>(item: T): T {
  const isEstimate = item.source_type === 'AI_ESTIMATE' || estimateLabels.has(item.match_type ?? '');
  if (isEstimate && item.confidence_label !== 'Estimated' && item.confidence_label !== 'Needs Review') {
    return { ...item, confidence_label: 'Estimated' };
  }
  if (!isEstimate && (item.confidence_label === 'Verified' || item.confidence_label === 'Matched') && hasImpossibleMacros(item)) {
    return {
      ...item,
      confidence_label: 'Needs Review',
      review_status: 'required',
      notes: [item.notes, impossibleReason].filter(Boolean).join(' '),
    };
  }
  return item;
}

export function finalizeMealResponse<T extends { items: LabeledItem[] }>(meal: T): T {
  return { ...meal, items: meal.items.map((item) => finalizeFoodItem(item)) };
}

export function finalizeSearchResults(results: FoodSearchResult[]): FoodSearchResult[] {
  return results.map((result) => {
    const original = result.items ?? [];
    const items = original.map((item) => finalizeFoodItem(item));
    const demoted = items.some((item, index) => item !== original[index]);
    const sourceLabel = result.estimated && result.sourceLabel !== 'Estimated' ? 'Estimated' as const : result.sourceLabel;
    const impossible = !result.estimated && typeof result.calories === 'number' && hasImpossibleMacros(result);
    if (!demoted && sourceLabel === result.sourceLabel && !impossible) return result;
    return {
      ...result,
      sourceLabel,
      items,
      needsReview: result.needsReview || demoted || impossible,
      reason: result.reason ?? (impossible ? impossibleReason : null),
    };
  });
}
