import type { ParsedFoodItem } from '@/lib/ai/types';
import type { MealAssistantResponse } from '@/lib/ai/mealAssistantSchema';
import { deterministicParse } from '@/lib/nutrition/ir/deterministicParse';
import type { MealIrItem } from '@/lib/nutrition/ir/mealIr';
import { checkFields } from '@/lib/nutrition/trust/fieldContract';

/**
 * The field contract on chat's logged items, judged against the person's own words in this message,
 * never against the AI's lookup text. Items this message doesn't name (earlier turns, a bare
 * correction like "it was a small actually") are left to the correction path. Labels only:
 * - a record that contradicts a stated field (size, fat level, brand, version, protein line) is Needs Review;
 * - a record that adds an identity field nobody said (whole milk, kids size, "Elite", fried) is Estimated;
 * - otherwise nothing changes.
 * It never raises a label and never changes an amount.
 */
const stop = new Set(['and', 'with', 'the', 'a', 'an', 'of', 'or', 'in', 'on', 'from', 'my', 'some', 'plain', 'regular', 'raw', 'cooked', 'nfs', 'ns', 'as', 'to', 'type', 'made']);

function tokens(text: string) {
  return new Set(text.toLowerCase().replace(/[^a-z0-9\s]+/g, ' ').split(/\s+/)
    .filter((word) => word.length > 1 && !stop.has(word))
    .map((word) => word.replace(/(?:ies)$/, 'y').replace(/(?<=[a-z]{3})(?:es|s)$/, '')));
}

function overlap(a: Set<string>, b: Set<string>) {
  let shared = 0;
  for (const word of a) {
    if (b.has(word) || (word.length >= 4 && [...b].some((other) => other.length >= 4 && (other.startsWith(word) || word.startsWith(other))))) shared += 1;
  }
  return shared;
}

/** The IR item the person described for this logged item, if their words name it. */
export function irItemFor(item: Pick<ParsedFoodItem, 'food_name'>, irItems: MealIrItem[]) {
  const name = tokens(item.food_name);
  let best: { ir: MealIrItem; score: number } | null = null;
  for (const ir of irItems) {
    const head = tokens([ir.food?.value, ir.brand?.value].filter(Boolean).join(' '));
    const score = overlap(head, name);
    if (score > 0 && (!best || score > best.score)) best = { ir, score };
  }
  return best?.ir ?? null;
}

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
