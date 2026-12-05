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
  // The unit carries the size on restaurant rows ("McDonald's Fries", "medium order").
  const result = checkFields(ir, { name: `${item.food_name} ${item.unit ?? ''}`.trim() }, { withIdentity: false });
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

const sizeLabels: Record<string, string> = { kids: 'kids', mini: 'mini', small: 'small', medium: 'medium', large: 'large', extra_large: 'extra large', family: 'family size', tall: 'tall', grande: 'grande', venti: 'venti', trenta: 'trenta' };
const sizeWordPattern = /\b(?:kids?|mini|fun size|small|medium|regular|large|extra large|xl|family size|tall|grande|venti|trenta)\b/gi;
const correctionFiller = new Set(['it', 'was', 'that', 'actually', 'no', 'nah', 'meant', 'make', 'change', 'one', 'size', 'instead', 'sorry', 'oh', 'wait', 'oops', 'mine', 'just', 'only', 'mean', 'to', 'is']);

/**
 * "it was a small actually", "no, a large", "make it a medium": a correction that only changes the
 * size of the item already logged. Returns the new size, or null when the message names a food or
 * isn't a correction.
 */
export function parseSizeOnlyCorrection(message: string): string | null {
  const text = message.toLowerCase().replace(/[^a-z0-9\s]+/g, ' ').replace(/\s+/g, ' ').trim();
  if (!/^(?:it was|that was|actually|no|nah|i meant|make it|make that|change it to|change that to|oh|wait|oops|sorry)\b/.test(text)) return null;
  const irItems = deterministicParse(text);
  if (irItems.length !== 1) return null;
  const size = irItems[0]!.size?.value;
  if (!size || !sizeLabels[size]) return null;
  const others = text.replace(sizeWordPattern, ' ').split(/\s+/).filter((word) => word && !['a', 'an', 'the', 'i'].includes(word));
  if (others.some((word) => !correctionFiller.has(word))) return null;
  return size;
}

/** The logged item's name with its size word set to `size` ("Large French Fries" -> "small French Fries"). */
export function withSize(foodName: string, size: string) {
  const label = sizeLabels[size] ?? size;
  const stripped = foodName.replace(sizeWordPattern, ' ').replace(/\s+/g, ' ').replace(/^[\s,]+|[\s,]+$/g, '');
  return `${label} ${stripped}`.trim();
}
