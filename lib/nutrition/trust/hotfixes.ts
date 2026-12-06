import type { ParsedFoodItem } from '@/lib/ai/types';
import type { FoodSearchResult } from '@/lib/food-search';
import { learnedFoodMatchKey } from '@/lib/nutrition/learnedFoods';

/**
 * Production food fixes that take effect in about a minute, without a deploy. When a person reports a
 * wrong food (or a sweep finds one), a reviewer adds a FoodHotfix row and every route that returns food
 * applies it after the exit check:
 * - block: the record is wrong for this query. Search drops it; chat, barcode and menu scan send it to
 *   Needs Review so nothing wrong is saved with a trusted label.
 * - review: the record may be right but needs a look (Needs Review everywhere, search keeps it).
 * - replace: the record's numbers are wrong. New numbers per 100 g are applied when the item's grams are
 *   known; otherwise it goes to Needs Review.
 * Like the exit check, a hotfix can only lower trust or correct numbers, never raise a label.
 */

export type HotfixAction = 'block' | 'review' | 'replace';

export type HotfixReplacement = {
  kcal: number;
  proteinG: number;
  carbsG: number;
  fatG: number;
  sourceName?: string;
  sourceUrl?: string;
};

export type FoodHotfixRule = {
  id: string;
  action: HotfixAction;
  recordMatch: string;
  queryMatch: string | null;
  replacement: HotfixReplacement | null;
  note: string;
};

export const blockedReason = 'This match was reported wrong. Pick the right food before saving.';
export const reviewReason = 'This match was reported. Check it before saving.';
export const correctedSourceName = 'MacroMesh correction';

const phraseKey = (text: string | null | undefined) => learnedFoodMatchKey(text ?? '');

/** Whole-word phrase match on normalized keys: "brown rice" is in "puffed brown rice cake", "rice" is not in "licorice". */
export function containsPhrase(haystack: string | null | undefined, phrase: string | null | undefined) {
  const needle = phraseKey(phrase);
  if (!needle) return false;
  // The haystack keeps every word plural or singular, so compare against both forms of its last word.
  const words = (haystack ?? '').toLowerCase().replace(/[’']s\b/g, '').replace(/[^a-z0-9]+/g, ' ').trim().split(' ').filter(Boolean);
  if (!words.length) return false;
  const singularized = words.map((word) => phraseKey(word) || word);
  const needleWords = needle.split(' ');
  const last = needleWords.length - 1;
  for (let start = 0; start + needleWords.length <= words.length; start += 1) {
    const fits = needleWords.every((word, offset) => {
      const index = start + offset;
      // Inner words must match as typed; the last word may be plural in the record ("nuggets").
      return offset === last ? singularized[index] === word || words[index] === word : words[index] === word || singularized[index] === word;
    });
    if (fits) return true;
  }
  return false;
}

const finite = (value: unknown): value is number => typeof value === 'number' && Number.isFinite(value) && value >= 0;

function parseReplacement(value: unknown): HotfixReplacement | null {
  if (!value || typeof value !== 'object') return null;
  const row = value as Record<string, unknown>;
  if (![row.kcal, row.proteinG, row.carbsG, row.fatG].every(finite)) return null;
  return {
    kcal: row.kcal as number,
    proteinG: row.proteinG as number,
    carbsG: row.carbsG as number,
    fatG: row.fatG as number,
    ...(typeof row.sourceName === 'string' ? { sourceName: row.sourceName } : {}),
    ...(typeof row.sourceUrl === 'string' ? { sourceUrl: row.sourceUrl } : {}),
  };
}

/** Drops rows that can't be applied safely (unknown action, empty match, replace without numbers). */
export function parseHotfixRows(rows: Array<{ id: string; action: string; recordMatch: string; queryMatch: string | null; replacement: unknown; note: string }>): FoodHotfixRule[] {
  return rows.flatMap((row) => {
    if (row.action !== 'block' && row.action !== 'review' && row.action !== 'replace') return [];
    const recordMatch = row.recordMatch.trim();
    if (/^id:/i.test(recordMatch) ? !recordMatch.slice(3).trim() : !phraseKey(recordMatch)) return [];
    const replacement = row.action === 'replace' ? parseReplacement(row.replacement) : null;
    // A replace with bad numbers still protects people: treat it as review.
    const action: HotfixAction = row.action === 'replace' && !replacement ? 'review' : row.action;
    return [{ id: row.id, action, recordMatch: row.recordMatch, queryMatch: row.queryMatch?.trim() || null, replacement, note: row.note }];
  });
}

type HotfixItem = Pick<ParsedFoodItem, 'food_name' | 'calories' | 'protein' | 'carbs' | 'fat' | 'confidence_label' | 'notes'>
  & Partial<Pick<ParsedFoodItem, 'sourceId' | 'providerCandidateId' | 'catalog_food_id' | 'original_user_text' | 'userTextSpan' | 'matched_query' | 'normalizedGrams' | 'source_name' | 'source_type' | 'is_trusted' | 'review_status' | 'match_type'>>;

type RecordRef = { name: string; ids: Array<string | null | undefined> };

/** `id:<record id>` pins a rule to one exact record (USDA fdcId, catalog id, provider id); anything else matches name words. */
function matchesRecord(rule: FoodHotfixRule, record: RecordRef) {
  const match = rule.recordMatch.trim();
  if (/^id:/i.test(match)) {
    const id = match.slice(3).trim().toLowerCase();
    return Boolean(id) && record.ids.some((value) => typeof value === 'string' && value.trim().toLowerCase() === id);
  }
  return containsPhrase(record.name, match);
}

/** The rule that applies to this record for these words, most severe first (block, replace, review). */
export function findHotfix(rules: FoodHotfixRule[], record: RecordRef, words: Array<string | null | undefined>) {
  const order: Record<HotfixAction, number> = { block: 0, replace: 1, review: 2 };
  return rules
    .filter((rule) => matchesRecord(rule, record))
    .filter((rule) => !rule.queryMatch || words.some((text) => containsPhrase(text, rule.queryMatch)))
    .sort((a, b) => order[a.action] - order[b.action])[0] ?? null;
}

const round1 = (value: number) => Math.round(value * 10) / 10;

function toReview<T extends HotfixItem>(item: T, reason: string): T {
  if (item.confidence_label === 'Needs Review' && item.notes?.includes(reason)) return item;
  return {
    ...item,
    confidence_label: 'Needs Review',
    review_status: 'required',
    ...(item.is_trusted ? { is_trusted: false } : {}),
    notes: [item.notes, reason].filter(Boolean).join(' '),
  };
}

/** Applies the first matching rule to one item. `said` is the person's words for this meal. */
export function applyHotfixToItem<T extends HotfixItem>(item: T, rules: FoodHotfixRule[], said?: string | null): T {
  if (!rules.length) return item;
  const rule = findHotfix(rules, { name: item.food_name, ids: [item.sourceId, item.providerCandidateId, item.catalog_food_id] }, [item.userTextSpan, item.original_user_text, item.matched_query, said]);
  if (!rule) return item;
  if (rule.action === 'block') return toReview(item, blockedReason);
  if (rule.action === 'review' || !rule.replacement) return toReview(item, reviewReason);
  const grams = item.normalizedGrams;
  if (!finite(grams) || grams <= 0) return toReview(item, reviewReason);
  const factor = grams / 100;
  const r = rule.replacement;
  // Corrected numbers are a reviewed record, so they can stay Matched, never Verified.
  const label = item.confidence_label === 'Verified' ? 'Matched' : item.confidence_label;
  return {
    ...item,
    calories: Math.round(r.kcal * factor),
    protein: round1(r.proteinG * factor),
    carbs: round1(r.carbsG * factor),
    fat: round1(r.fatG * factor),
    confidence_label: label,
    source_name: r.sourceName ?? correctedSourceName,
  };
}

type Totals = { calories: number; protein: number; carbs: number; fat: number; fiber: number; sugar: number; sodium: number };

function sumTotals(items: Array<HotfixItem & Partial<Pick<ParsedFoodItem, 'fiber' | 'sugar' | 'sodium'>>>, previous: Totals): Totals {
  const add = (key: keyof Totals) => Math.round(items.reduce((sum, item) => sum + Number(item[key] ?? 0), 0) * 10) / 10;
  return { ...previous, calories: Math.round(add('calories')), protein: add('protein'), carbs: add('carbs'), fat: add('fat') };
}

export function applyHotfixesToMeal<T extends { items: HotfixItem[]; totals?: Totals }>(meal: T, rules: FoodHotfixRule[], said?: string | null): T {
  if (!rules.length) return meal;
  const items = meal.items.map((item) => applyHotfixToItem(item, rules, said));
  if (items.every((item, index) => item === meal.items[index])) return meal;
  const numbersChanged = items.some((item, index) => item.calories !== meal.items[index]!.calories);
  return { ...meal, items, ...(numbersChanged && meal.totals ? { totals: sumTotals(items, meal.totals) } : {}) };
}

/** Same coverage as guardAssistantAmounts: the meal, the pending meal and the items kept for follow-ups. */
export function applyHotfixesToAssistant<T extends {
  meal: { items: ParsedFoodItem[]; totals: Totals };
  next_state: { currentMealItems?: ParsedFoodItem[] | null; pendingMeal?: { items?: ParsedFoodItem[] | null; totals?: Totals } | null };
}>(response: T, rules: FoodHotfixRule[], said?: string | null): T {
  if (!rules.length) return response;
  const meal = applyHotfixesToMeal(response.meal, rules, said);
  const state = response.next_state;
  const current = state.currentMealItems?.map((item) => applyHotfixToItem(item, rules, said));
  const pendingMeal = state.pendingMeal?.items
    ? applyHotfixesToMeal({ ...state.pendingMeal, items: state.pendingMeal.items }, rules, said)
    : state.pendingMeal;
  const currentChanged = current?.some((item, index) => item !== state.currentMealItems?.[index]);
  if (meal === response.meal && !currentChanged && pendingMeal?.items === state.pendingMeal?.items) return response;
  return {
    ...response,
    meal,
    next_state: { ...state, ...(currentChanged ? { currentMealItems: current } : {}), ...(pendingMeal ? { pendingMeal } : {}) },
  };
}

const gramUnits = new Set(['g', 'gram', 'grams']);

/** Search: blocked records disappear, reviewed ones are flagged, replaced ones get new numbers. */
export function applyHotfixesToSearch(results: FoodSearchResult[], rules: FoodHotfixRule[], query: string, options: { dropBlocked?: boolean } = {}): FoodSearchResult[] {
  const dropBlocked = options.dropBlocked ?? true;
  if (!rules.length) return results;
  return results.flatMap((result) => {
    const name = [result.brand ?? result.restaurant, result.name].filter(Boolean).join(' ');
    const rule = findHotfix(rules, { name, ids: [result.id, result.providerId] }, [query]);
    if (!rule) return [result];
    if (rule.action === 'block' && dropBlocked) return [];
    const items = result.items.map((item) => applyHotfixToItem(item, [rule], query));
    const grams = gramUnits.has(result.servingUnit.trim().toLowerCase()) ? result.servingQuantity : null;
    if (rule.action === 'replace' && rule.replacement && grams && grams > 0) {
      const factor = grams / 100;
      const r = rule.replacement;
      return [{
        ...result,
        calories: Math.round(r.kcal * factor),
        protein: round1(r.proteinG * factor),
        carbs: round1(r.carbsG * factor),
        fat: round1(r.fatG * factor),
        sourceName: r.sourceName ?? correctedSourceName,
        items,
      }];
    }
    return [{ ...result, items, needsReview: true, reason: result.reason ?? (rule.action === 'block' ? blockedReason : reviewReason) }];
  });
}
