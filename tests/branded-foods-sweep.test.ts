import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';

import { describe, expect, it } from 'vitest';

import type { ParsedFoodItem } from '@/lib/ai/types';
import { normalizeParsedMealResponse } from '@/lib/ai/normalize';
import { buildFoodSearchResponse, resetFoodSearchCaches, type FoodSearchResult } from '@/lib/food-search';
import { isFoodWord } from '@/lib/nutrition/trust/foodVocabulary';
import type { NutritionLookupProvider } from '@/lib/nutrition/types';

/**
 * Branded Food Search sweep. Each Open Food Facts product is searched by name the way people type it
 * ("<brand> <product>" and a short "<brand> <first words>"), against a provider that returns every
 * product sharing a word with the query: the real product plus look-alikes from the same and other
 * brands. Food Search must put the right product first, and must never show another brand's
 * product as a confident match.
 *
 * CI gates on tests/fixtures/branded-foods-sample.json. The full 10,000-food run sets
 * BRANDED_FOODS_FILE (see .github/workflows/branded-foods-sweep.yml) and prints BRANDEDSUMMARY.
 */
type BrandedFood = {
  code: string;
  brand: string;
  name: string;
  servingGrams: number | null;
  kcal100: number;
  protein100: number;
  carbs100: number;
  fat100: number;
};

const words = (text: string) => text.toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim().split(' ').filter((word) => word.length > 1);
// Provider search is stemmed, like USDA and Open Food Facts full-text search.
const stem = (word: string) => (word.length > 3 ? word.replace(/(?:es|s)$/, '') : word);
const filler = new Set(['and', 'with', 'the', 'of', 'in', 'for', 'oz', 'fl', 'ct', 'pack', 'original', 'flavor', 'flavored']);

function loadFoods(): BrandedFood[] {
  const file = process.env.BRANDED_FOODS_FILE
    ? resolve(process.env.BRANDED_FOODS_FILE)
    : resolve('tests/fixtures/branded-foods-sample.json');
  if (!existsSync(file)) return [];
  return JSON.parse(readFileSync(file, 'utf8')) as BrandedFood[];
}

function displayName(food: BrandedFood) {
  return `${food.brand} ${food.name}`;
}

function toItem(food: BrandedFood): ParsedFoodItem {
  const grams = food.servingGrams ?? 100;
  const scale = grams / 100;
  return {
    food_name: displayName(food),
    quantity: food.servingGrams ? 1 : 100,
    unit: food.servingGrams ? 'serving' : 'g',
    calories: Math.round(food.kcal100 * scale),
    protein: Math.round(food.protein100 * scale * 10) / 10,
    carbs: Math.round(food.carbs100 * scale * 10) / 10,
    fat: Math.round(food.fat100 * scale * 10) / 10,
    fiber: 0,
    sugar: 0,
    sodium: 0,
    notes: 'Open Food Facts fixture',
    is_trusted: true,
    source_type: 'GENERIC_REFERENCE',
    source_name: 'Open Food Facts',
    source_brand: food.brand,
    confidence_label: 'Matched',
    provider_used: 'open-food-facts',
    used_ai_fallback: false,
  } as ParsedFoodItem;
}

function buildIndex(foods: BrandedFood[]) {
  const index = new Map<string, number[]>();
  foods.forEach((food, position) => {
    for (const word of new Set(words(displayName(food)).map(stem))) {
      if (filler.has(word)) continue;
      const list = index.get(word) ?? [];
      list.push(position);
      index.set(word, list);
    }
  });
  return index;
}

function lookalikeProvider(foods: BrandedFood[], index: Map<string, number[]>): NutritionLookupProvider {
  return {
    id: 'open-food-facts',
    capabilities: { search: true, barcode: false, details: false, suggest: true },
    getStatus: () => ({ configured: true }),
    lookup: async () => null,
    searchCandidates: async ({ normalizedQuery }) => {
      const overlap = new Map<number, number>();
      const queryText = `${normalizedQuery.brandHint ?? ''} ${normalizedQuery.searchText}`;
      for (const word of new Set(words(queryText).map(stem))) {
        const hits = index.get(word) ?? [];
        // Very common words ("chocolate") would return thousands; keep the provider realistic.
        for (const position of hits.slice(0, 400)) overlap.set(position, (overlap.get(position) ?? 0) + 1);
      }
      return [...overlap.entries()]
        .sort((left, right) => right[1] - left[1] || left[0] - right[0])
        .slice(0, 15)
        .map(([position]) => normalizeParsedMealResponse({
          needs_clarification: false,
          clarifying_question: null,
          meal_type: 'snack',
          confidence_score: 0.86,
          items: [toItem(foods[position]!)],
        }));
    },
  } as NutritionLookupProvider;
}

function casualQuery(food: BrandedFood) {
  const brandWords = new Set(words(food.brand));
  const nameWords = words(food.name).filter((word) => !brandWords.has(word) && !filler.has(word) && !/^\d/.test(word));
  return `${food.brand} ${nameWords.slice(0, 2).join(' ')}`.trim();
}

const sameText = (left: string, right: string) => words(left).join(' ') === words(right).join(' ');

type Outcome = 'right' | 'same_brand_variant' | 'other_brand_flagged' | 'other_brand_confident' | 'dropped' | 'empty';

function grade(food: BrandedFood, form: 'full' | 'casual', results: FoodSearchResult[]): Outcome {
  if (!results.length) return 'empty';
  const top = results[0]!;
  const target = displayName(food);
  if (sameText(top.name, target)) return 'right';
  // "Smucker's" and "Smuckers", "Smart food" and "Smartfood" are the same brand.
  // Open Food Facts spells one brand many ways ("Pete and Gerry" / "Pete & Gerry's", "Smuckers" /
  // "Smucker's", "Frank's RedHot" / "FRANK'S MARCA EXCLUSIVA"), so compare without possessives and
  // "and", and accept the brand's leading word when it is distinctive (5+ letters).
  const brandKey = (text: string) => words(text.replace(/&/g, ' ')).filter((word) => word !== 'and' && word !== 's').map((word) => word.replace(/s$/, ''));
  const brandWords = brandKey(food.brand);
  const topWords = brandKey(`${top.name} ${top.brand ?? ''}`);
  const brandCompact = brandWords.join('');
  const topCompact = topWords.join('');
  const leading = brandWords[0] ?? '';
  const sameBrand = brandCompact.length > 0 && (topCompact.includes(brandCompact) || (leading.length >= 5 && !isFoodWord(leading) && topWords[0] === leading));
  if (sameBrand) return form === 'casual' || results.some((result) => sameText(result.name, target)) ? 'same_brand_variant' : 'dropped';
  return top.needsReview || top.estimated ? 'other_brand_flagged' : 'other_brand_confident';
}

async function sweep(foods: BrandedFood[]) {
  const index = buildIndex(foods);
  const provider = lookalikeProvider(foods, index);
  const noAi = { resolveQuery: async () => null, rankCandidates: async () => null };
  const tally: Record<string, number> = {};
  const failures: string[] = [];
  for (const food of foods) {
    for (const form of ['full', 'casual'] as const) {
      const query = form === 'full' ? displayName(food) : casualQuery(food);
      if (words(query).length < 2) continue;
      resetFoodSearchCaches();
      const response = await buildFoodSearchResponse(
        { query, customFoods: [], favoriteMeals: [], recentMeals: [], catalogFoods: [] },
        { providers: [provider], catalogFoods: [], ai: noAi },
      );
      const outcome = grade(food, form, response.results);
      const key = `${form}:${outcome}`;
      tally[key] = (tally[key] ?? 0) + 1;
      if (outcome === 'other_brand_confident' || (form === 'full' && (outcome === 'empty' || outcome === 'dropped'))) {
        failures.push(`${key} | ${query} | top: ${response.results[0]?.name ?? '(none)'}`);
      }
    }
  }
  return { tally, failures };
}

const foods = loadFoods();

describe.skipIf(!foods.length)('branded Food Search sweep', () => {
  it(`finds the right product for ${foods.length} branded foods`, { timeout: 30 * 60_000 }, async () => {
    const { tally, failures } = await sweep(foods);
    process.stdout.write(`BRANDEDSUMMARY ${JSON.stringify({ foods: foods.length, ...tally })}\n`);
    for (const failure of failures.slice(0, 400)) process.stdout.write(`BRANDEDFAIL ${failure}\n`);

    const fullTotal = Object.entries(tally).filter(([key]) => key.startsWith('full:')).reduce((sum, [, count]) => sum + count, 0);
    const confidentWrong = (tally['full:other_brand_confident'] ?? 0) + (tally['casual:other_brand_confident'] ?? 0);
    // Gates: another brand's product is never a confident top match, and the exact product name
    // finds that product almost always.
    if (!process.env.BRANDED_FOODS_FILE) {
      expect(confidentWrong).toBe(0);
      expect((tally['full:right'] ?? 0) / fullTotal).toBeGreaterThanOrEqual(0.97);
    }
  });
});
