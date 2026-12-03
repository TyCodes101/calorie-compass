import { writeFileSync } from 'node:fs';
import { afterAll, beforeEach, describe, expect, it } from 'vitest';

import { resolveFoodIntelligenceItem } from '@/lib/food-intelligence/engine';
import { resetFoodSearchCaches } from '@/lib/food-search';
import { buildProviderMealResponse } from '@/lib/nutrition/providers/providerNormalization';
import type { NutritionLookupProvider } from '@/lib/nutrition/types';
import fixture from './fixtures/nutrition-corpus-v2.json';

const seeds = fixture.cases.slice(0, 60);
const observed: Array<{ id: string; variants: number; failures: number; conservativeDowngrades: number; failuresByVariant: string[] }> = [];
const numberWords: Record<string, string> = { '1': 'one', '2': 'two', '3': 'three', '4': 'four', '5': 'five', '6': 'six' };

function variants(query: string) {
  const numberForm = query.replace(/^\s*(\d+)\b/, (match, digit: string) => `${numberWords[digit] ?? digit}${match.endsWith(' ') ? ' ' : ' '}`);
  const words = query.split(/\s+/);
  const nonFoodWords = new Set(['a', 'an', 'the', 'of', 'with', 'and', 'for', 'to', 'g', 'gram', 'grams', 'oz', 'ounce', 'ounces', 'ml', 'cup', 'cups', 'tbsp', 'tsp', 'slice', 'slices', 'piece', 'pieces', 'serving', 'servings', 'bowl', 'plate', 'large', 'medium', 'small']);
  const typoIndex = words.findIndex((word, index) => index > 0 && /^[a-z]{5,}$/i.test(word) && !nonFoodWords.has(word.toLowerCase()));
  const typo = [...words];
  if (typoIndex >= 0) typo[typoIndex] = `${typo[typoIndex].slice(0, -1)}x`;
  return [
    query.toUpperCase(),
    `${query.replace(/[.!?]+$/, '')}!`,
    `I had ${query}`,
    `for lunch ${query}`,
    numberForm,
    typo.join(' '),
  ];
}

async function resolve(query: string, row: (typeof fixture.cases)[number]) {
  const provider: NutritionLookupProvider = {
    id: 'frozen-v2-metamorphic',
    lookup: () => null,
    searchCandidates: ({ normalizedQuery, mealType }) => row.providers.map((candidate, index) => buildProviderMealResponse({
      normalizedQuery,
      mealType,
      candidate: {
        providerId: candidate.provider,
        providerFoodId: `${row.id}-${index}`,
        name: candidate.name,
        brand: candidate.brand ?? null,
        servingQuantity: candidate.basis[0],
        servingUnit: candidate.basis[1],
        servingWeightGrams: candidate.basis[2],
        nutrition: { calories: candidate.nutrition[0], protein: candidate.nutrition[1], carbs: candidate.nutrition[2], fat: candidate.nutrition[3] },
        sourceName: `Frozen ${candidate.provider} fixture`,
        confidence: candidate.adversarial ? 0.99 : 0.82,
        exactBrandMatch: Boolean(candidate.brand),
        exactRestaurantMatch: candidate.provider === 'restaurant',
      },
    })).filter((response): response is NonNullable<typeof response> => response !== null),
  };
  const result = await resolveFoodIntelligenceItem({ query, mealType: 'lunch', origin: 'chat' }, {
    search: { providers: [provider], catalogFoods: [], ai: { resolveQuery: () => null, rankCandidates: () => null } },
  });
  const item = result?.items[0];
  return { state: result?.needs_clarification ? 'Clarify' : item?.confidence_label ?? 'No result', identity: item?.food_name?.toLowerCase() ?? null };
}

describe('nutrition corpus v2 metamorphic stability', () => {
  beforeEach(resetFoodSearchCaches);

  it('keeps state and selected identity stable across text-only variants for 60 seeds', async () => {
    expect(seeds).toHaveLength(60);
    for (const row of seeds) {
      const baseline = await resolve(row.query, row);
      const failures: string[] = [];
      let conservativeDowngrades = 0;
      for (const variant of variants(row.query)) {
        const actual = await resolve(variant, row);
        if (actual.identity !== baseline.identity) {
          failures.push(`${variant} [${baseline.state}/${baseline.identity} => ${actual.state}/${actual.identity}]`);
          continue;
        }
        const malformedTypo = /\b[a-z]{5,}x\b/i.test(variant);
        if (actual.state !== baseline.state) {
          if (malformedTypo && baseline.state === 'Matched' && actual.state === 'Needs Review') conservativeDowngrades += 1;
          else failures.push(`${variant} [${baseline.state} => ${actual.state}]`);
        }
      }
      observed.push({ id: row.id, variants: variants(row.query).length, failures: failures.length, conservativeDowngrades, failuresByVariant: failures });
      if (!row.expected_fail) expect(failures, row.id).toEqual([]);
    }
  }, 15_000);

  afterAll(() => {
    const output = process.env.NUTRITION_CORPUS_V2_METAMORPHIC_REPORT;
    if (output && observed.length === seeds.length) writeFileSync(output, `${JSON.stringify({ seeds: observed.length, variants: observed.reduce((total, row) => total + row.variants, 0), unstableSeeds: observed.filter((row) => row.failures > 0).length, unstableVariants: observed.reduce((total, row) => total + row.failures, 0), conservativeDowngrades: observed.reduce((total, row) => total + row.conservativeDowngrades, 0), cases: observed }, null, 2)}\n`);
  });
});
