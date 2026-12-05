import type { ParsedFoodItem } from '@/lib/ai/types';
import type { MealAssistantResponse } from '@/lib/ai/mealAssistantSchema';
import { deterministicParse } from '@/lib/nutrition/ir/deterministicParse';
import { sumNutrition } from '@/lib/nutrition';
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

const packPattern = /\b(?:lot de|pack of|box of)\s+(\d{1,2})\b|\b(\d{1,2})\s*-?\s*(?:piece|pieces|pc|pcs|count|ct|pack|pk)\b/i;

/**
 * "10 piece mcnuggets" matched to a "Chicken McNuggets, 4 piece" record was logged as 10 packs
 * (1,740 kcal). When the person counted pieces and the record is an N-piece pack, the amount is
 * count / N packs, from the record's own numbers.
 */
export function applyPackCount<T extends ParsedFoodItem>(item: T, irItems: MealIrItem[]): T {
  const pack = item.food_name.match(packPattern);
  const size = pack ? Number(pack[1] ?? pack[2]) : 0;
  if (size < 2) return item;
  const ir = irItemFor(item, irItems);
  const count = ir?.count?.value ?? null;
  if (!ir || !count || count < 2 || item.quantity !== count) return item;
  if (!/^(?:pieces?|pcs?|nuggets?|count|ct|items?|each|)$/i.test((item.unit ?? '').trim())) return item;
  // Only when the record's own pack was multiplied by the count (scale = count packs).
  const scale = item.nutrition_basis?.scale_factor;
  if (!scale || Math.abs(scale - count) > 0.01 || item.nutrition_basis?.type === 'per_100g') return item;
  const factor = 1 / size;
  const r1 = (value: number) => Math.round(value * factor * 10) / 10;
  return {
    ...item,
    calories: Math.round(item.calories * factor),
    protein: r1(item.protein),
    carbs: r1(item.carbs),
    fat: r1(item.fat),
    fiber: r1(item.fiber ?? 0),
    sugar: r1(item.sugar ?? 0),
    sodium: Math.round((item.sodium ?? 0) * factor),
    normalizedGrams: typeof item.normalizedGrams === 'number' ? Math.round(item.normalizedGrams * factor) : item.normalizedGrams,
    nutrition_basis: item.nutrition_basis ? { ...item.nutrition_basis, scale_factor: item.nutrition_basis.scale_factor * factor } : item.nutrition_basis,
    notes: [item.notes, `That record is a ${size}-piece pack, so ${count} pieces is ${Math.round((count / size) * 100) / 100} packs.`].filter(Boolean).join(' '),
  };
}

const formatKcal = (value: number) => Math.round(value).toLocaleString('en-US');

export function applyMealContract<T extends Pick<MealAssistantResponse, 'meal' | 'next_state'> & { assistant_reply?: string }>(
  response: T,
  message: string,
): T {
  const irItems = deterministicParse(message);
  if (!irItems.length) return response;
  const fix = (item: ParsedFoodItem) => applyFieldContractToItem(applyPackCount(applyContainerCup(item, message), irItems), irItems);
  const items = response.meal.items.map(fix);
  if (items.every((item, index) => item === response.meal.items[index])) return response;
  const state = response.next_state;
  const apply = (list?: ParsedFoodItem[] | null) => list?.map(fix);
  // The reply quoted the old numbers: say the new ones.
  const amountsChanged = items.some((item, index) => item.calories !== response.meal.items[index]!.calories);
  const reply = amountsChanged
    ? `I logged ${items.map((item) => item.food_name).join(', ')}: about ${formatKcal(sumNutrition(items).calories)} calories. Review it below before saving.`
    : null;
  return {
    ...response,
    ...(reply && typeof response.assistant_reply === 'string' ? { assistant_reply: reply } : {}),
    meal: { ...response.meal, items, totals: sumNutrition(items) },
    next_state: {
      ...state,
      ...(reply && 'lastAssistantReply' in state ? { lastAssistantReply: reply } : {}),
      currentMealItems: apply(state.currentMealItems) ?? state.currentMealItems,
      pendingMeal: state.pendingMeal
        ? (() => {
          const pendingItems = apply(state.pendingMeal.items) ?? state.pendingMeal.items;
          return { ...state.pendingMeal, items: pendingItems, ...(state.pendingMeal.totals ? { totals: sumNutrition(pendingItems) } : {}) };
        })()
        : state.pendingMeal,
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

const containerCupFoods = /\b(?:yogurt|yoghurt|skyr|pudding|applesauce|apple sauce|fruit cup|jello|jell o|cottage cheese)\b/;
/** A single-serve cup, by the size most of these are sold in (Greek yogurt and skyr: 5.3 oz). */
const containerCupGrams = (text: string) => (/\b(?:pudding|jello|jell o)\b/.test(text) ? 99 : /\b(?:applesauce|apple sauce|fruit cup)\b/.test(text) ? 113 : 150);

/**
 * "nonfat greek yogurt cup": a cup after the food is the container, not a measuring cup (245 g).
 * An item logged as one measuring cup is rescaled to a single-serve container, labeled Estimated
 * with the size in the note. A stated "1 cup of yogurt" is left alone.
 */
export function applyContainerCup<T extends ParsedFoodItem>(item: T, message: string): T {
  const text = ` ${message.toLowerCase().replace(/[^a-z0-9\s]+/g, ' ').replace(/\s+/g, ' ')} `;
  if (!containerCupFoods.test(text) || !/\b(?:yogurt|yoghurt|skyr|pudding|applesauce|apple sauce|fruit|jello|jell o|cheese) cups?\b/.test(text)) return item;
  if (/\b(?:\d+(?:\.\d+)?|a|one|half a|1\/2)\s+cups?\s+of\b/.test(text)) return item;
  if (!containerCupFoods.test(item.food_name.toLowerCase()) || !/^cups?$/i.test(item.unit.trim()) || item.quantity !== 1) return item;
  const basis = item.nutrition_basis;
  const grams = item.normalizedGrams ?? (basis?.provider_weight_grams && basis.scale_factor ? basis.provider_weight_grams * basis.scale_factor : null);
  const target = containerCupGrams(text);
  if (!grams || grams <= target * 1.15) return item;
  const factor = target / grams;
  const r1 = (value: number) => Math.round(value * factor * 10) / 10;
  return {
    ...item,
    unit: 'container',
    calories: Math.round(item.calories * factor),
    protein: r1(item.protein),
    carbs: r1(item.carbs),
    fat: r1(item.fat),
    fiber: r1(item.fiber ?? 0),
    sugar: r1(item.sugar ?? 0),
    sodium: Math.round((item.sodium ?? 0) * factor),
    normalizedGrams: target,
    normalizedOunces: Math.round((target / 28.35) * 10) / 10,
    nutrition_basis: basis ? { ...basis, scale_factor: basis.scale_factor * factor } : basis,
    confidence_label: item.confidence_label === 'Needs Review' ? 'Needs Review' : 'Estimated',
    is_trusted: false,
    notes: [item.notes, `Logged a single-serve cup (${target} g). Say the size if it was different.`].filter(Boolean).join(' '),
  };
}
