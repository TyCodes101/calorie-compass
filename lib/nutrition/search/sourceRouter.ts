import type { FoodSearchResult } from '@/lib/food-search';
import { normalizeFoodQuery } from '@/lib/nutrition/normalizeFoodQuery';
import { detectBrands, normalizeBrandText, type BrandEntry } from '@/lib/nutrition/trust/brandLexicon';
import { namedWordsInQuery } from '@/lib/nutrition/trust/foodVocabulary';

/**
 * Which kind of source may hold the top slot for a Food Search query. It adds no network calls: it
 * only decides which of the candidates already found may look like a match.
 * - restaurant: a chain's own dish. Never a grocery product of that brand, never another dish.
 * - package: a named product. Never a general record shown as a match (handled by the identity gate).
 * - generic: an unbranded food. USDA's general records rank above any one brand's product.
 * - composite: a mix of foods ("jack and coke"). Any single record covers only part of it.
 */
export type SearchRoute = 'restaurant' | 'package' | 'generic' | 'composite';

const spirits = /\b(?:jack|jack daniels|captain|captain morgan|rum|vodka|whiskey|whisky|bourbon|tequila|gin|fireball|jameson|crown|crown royal|titos|bacardi|malibu)\b/;
const mixers = /\b(?:coke|cola|coca cola|sprite|ginger ale|soda|tonic|red bull|cranberry|orange juice|lemonade|diet coke|pepsi|dr pepper)\b/;

/** Words that describe size, format or filler, not which dish it is. */
const dishFillers = new Set([
  'a', 'an', 'the', 'my', 'some', 'of', 'and', 'with', 'n', 'small', 'medium', 'large', 'regular', 'big', 'little',
  'order', 'side', 'meal', 'combo', 'box', 'piece', 'pieces', 'count', 'ct', 'one', 'two', 'three', 'size', 'original', 'classic',
]);

function words(text: string) {
  return normalizeBrandText(text).trim().split(' ').filter(Boolean);
}

function brandWords(entries: BrandEntry[]) {
  return new Set(entries.flatMap((entry) => [entry.canonical, ...entry.aliases].flatMap(words)));
}

export function classifySearchQuery(query: string): SearchRoute {
  const normalized = normalizeFoodQuery(query);
  const text = normalizeBrandText(normalized.normalizedText || query);
  if (spirits.test(text) && mixers.test(text) && /\b(?:and|n|with|&)\b/.test(normalizeBrandText(query))) return 'composite';
  const brands = detectBrands(`${query} ${normalized.searchText}`);
  if (brands.some((entry) => entry.kind === 'restaurant')) return 'restaurant';
  if (brands.length || normalized.brandHint) return 'package';
  return namedWordsInQuery(normalized.searchText).length ? 'package' : 'generic';
}

function sameWord(left: string, right: string) {
  if (left === right) return true;
  const root = (word: string) => (word.length > 3 ? word.replace(/(?:es|s)$/, '') : word);
  return root(left) === root(right) || (left.length >= 4 && right.startsWith(left));
}

/** The words of a restaurant query that name the dish: "dunkin glazed donut" -> glazed, donut. */
function dishWords(query: string, chainWords: Set<string>) {
  const normalized = normalizeFoodQuery(query);
  return words(normalized.searchText || query).filter((word) => !chainWords.has(word) && !dishFillers.has(word) && !/^\d/.test(word));
}

function flag(result: FoodSearchResult, reason: string): FoodSearchResult {
  return {
    ...result,
    needsReview: true,
    reason,
    items: result.items.map((item) => ({
      ...item,
      confidence_label: item.confidence_label === 'Estimated' ? 'Estimated' as const : 'Needs Review' as const,
      review_status: 'required' as const,
      notes: [item.notes, reason].filter(Boolean).join(' '),
    })),
  };
}

function exempt(result: FoodSearchResult) {
  return result.estimated || result.sourceLabel === 'Custom' || result.sourceLabel === 'Favorite' || result.sourceLabel === 'Recent';
}

export function applySearchRoute(query: string, results: FoodSearchResult[]): FoodSearchResult[] {
  if (!results.length || /^\d{8,14}$/.test(query.trim())) return results;
  const route = classifySearchQuery(query);
  const normalized = normalizeFoodQuery(query);

  if (route === 'restaurant') {
    const chains = detectBrands(`${query} ${normalized.searchText}`).filter((entry) => entry.kind === 'restaurant');
    const chainWords = brandWords(chains);
    const dish = dishWords(query, chainWords);
    if (!dish.length) return results;
    const chainName = chains[0]?.canonical ?? 'that restaurant';
    return results.map((result) => {
      if (exempt(result) || result.needsReview) return result;
      // "Dunkin' Donuts coffee ice cream" for "dunkin glazed donut": the chain's words don't count.
      const recordWords = words(result.name).filter((word) => !chainWords.has(word));
      const recordCompact = recordWords.join('');
      const namesDish = dish.some((word) => recordWords.some((recordWord) => sameWord(word, recordWord))
        || (word.length >= 5 && recordCompact.includes(word.replace(/s$/, ''))));
      return namesDish ? result : flag(result, `No exact ${chainName} match for this item. This is a different item; check it before saving.`);
    });
  }

  if (route === 'composite') {
    return results.map((result) => (exempt(result) || result.needsReview
      ? result
      : flag(result, 'This is a mixed drink. This result covers only one part of it, so log it in chat to count both.')));
  }

  if (route === 'generic') {
    // "oj" is orange juice, not Tropicana: a general record goes first when there is one.
    const general = (result: FoodSearchResult) => exempt(result) || (!result.brand && !result.restaurant);
    if (!results.some(general)) return results;
    const order = (result: FoodSearchResult) => (result.needsReview ? 2 : 0) + (general(result) ? 0 : 1);
    return results.map((result, index) => ({ result, index }))
      .sort((left, right) => order(left.result) - order(right.result) || left.index - right.index)
      .map(({ result }) => result);
  }

  return results;
}
