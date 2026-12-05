import type { ParsedFoodItem } from '@/lib/ai/types';
import type { MealAssistantResponse } from '@/lib/ai/mealAssistantSchema';
import { deterministicParse } from '@/lib/nutrition/ir/deterministicParse';
import type { MealIrItem } from '@/lib/nutrition/ir/mealIr';
import { irItemFor } from '@/lib/nutrition/ir/matchItem';

export { irItemFor };
import { checkFields } from '@/lib/nutrition/trust/fieldContract';
import { detectBrands, normalizeBrandText } from '@/lib/nutrition/trust/brandLexicon';

const genericFormWords = new Set(['shake', 'shakes', 'drink', 'drinks', 'protein', 'bar', 'bars', 'milk', 'bottle', 'the', 'a', 'one', 'gram', 'grams', 'g']);

/**
 * The field contract on chat's logged items, judged against the person's own words in this message,
 * never against the AI's lookup text. Items this message doesn't name (earlier turns, a bare
 * correction like "it was a small actually") are left to the correction path. Labels only:
 * - a record that contradicts a stated field (size, fat level, brand, version, protein line) is Needs Review;
 * - a record that adds an identity field nobody said (whole milk, kids size, "Elite", fried) is Estimated;
 * - otherwise nothing changes.
 * It never raises a label and never changes an amount.
 */
const trustedLabels = new Set(['Verified', 'Matched']);

export function applyFieldContractToItem<T extends ParsedFoodItem>(item: T, irItems: MealIrItem[]): T {
  if (!trustedLabels.has(item.confidence_label ?? '') || item.source_type === 'AI_ESTIMATE') return item;
  const ir = irItemFor(item, irItems);
  if (!ir) return item;
  const result = checkFields(ir, { name: item.food_name }, { withIdentity: false });
  const values = Object.values(result.verdicts);
  const note = (reason: string | null) => [item.notes, reason].filter(Boolean).join(' ');
  if (values.includes('conflict')) {
    return { ...item, confidence_label: 'Needs Review', review_status: 'required', is_trusted: false, notes: note(result.reason) };
  }
  if (values.includes('unstated_added')) {
    return { ...item, confidence_label: 'Estimated', is_trusted: false, notes: note(result.reason) };
  }
  return item;
}

export function applyMealContract<T extends Pick<MealAssistantResponse, 'meal' | 'next_state'>>(
  response: T,
  message: string,
): T {
  const irItems = deterministicParse(message);
  if (!irItems.length) return response;
  const items = response.meal.items.map((item) => applyFieldContractToItem(item, irItems));
  if (items.every((item, index) => item === response.meal.items[index])) return response;
  const state = response.next_state;
  const apply = (list?: ParsedFoodItem[] | null) => list?.map((item) => applyFieldContractToItem(item, irItems));
  return {
    ...response,
    meal: { ...response.meal, items },
    next_state: {
      ...state,
      currentMealItems: apply(state.currentMealItems) ?? state.currentMealItems,
      pendingMeal: state.pendingMeal ? { ...state.pendingMeal, items: apply(state.pendingMeal.items) ?? state.pendingMeal.items } : state.pendingMeal,
    },
  };
}

/**
 * "the 42 gram fairlife shake": 42 g is the protein line that names the product, not the weight.
 * Before lookup, the item's name carries the line ("... 42g protein") so the exact product is found;
 * the existing protein-line rule then logs one serving of it.
 */
export function applyStatedProteinLine<T extends { name: string; brand?: string | null }>(item: T, message: string): T {
  const irItems = deterministicParse(message).filter((ir) => ir.nutrientLine);
  if (!irItems.length) return item;
  const ir = irItemFor({ food_name: [item.brand ?? '', item.name].filter(Boolean).join(' ') }, irItems)
    ?? (irItems.length === 1 && deterministicParse(message).length === 1 ? irItems[0]! : null);
  const grams = ir?.nutrientLine?.value.grams;
  if (!grams || new RegExp(`\\b${grams}\\s*(?:g|grams?)\\b`, 'i').test(item.name)) return item;
  // Only a generic name ("Fairlife Shake"): a product the parser already named ("Core Power Elite") is left alone.
  const brandWords = new Set(detectBrands(`${item.brand ?? ''} ${item.name}`).flatMap((entry) => [entry.canonical, ...entry.aliases])
    .flatMap((alias) => normalizeBrandText(alias).trim().split(/\s+/)));
  const rest = normalizeBrandText(item.name).trim().split(/\s+/).filter((word) => word && !brandWords.has(word) && !genericFormWords.has(word));
  if (rest.length) return item;
  return { ...item, name: `${item.name} ${grams}g protein` };
}
