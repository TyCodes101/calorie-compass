import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import { describe, expect, it } from 'vitest';

import { gateFoodSearchResults, type FoodSearchResult } from '@/lib/food-search';

// Brand pairs that share a word, plus confidently wrong records from the Dec 2026 sweeps.
// Regenerate with `npx tsx scripts/build-collision-corpus.ts`.
type CollisionCase = {
  id: string;
  query: string;
  record: { name: string; brand: string | null };
  expect: 'drop' | 'keep' | 'flag';
  source: string;
};

const corpus: CollisionCase[] = JSON.parse(readFileSync(join(__dirname, '../fixtures/corpus/collisions.json'), 'utf8'));
corpus.push(
  { id: 'FUZZY_IDENTITY-elote', query: 'elote', record: { name: 'Fairlife Core Power Elite 42g Protein Shake', brand: 'Fairlife' }, expect: 'drop', source: 'PR #96 live sweep' },
  { id: 'FUZZY_IDENTITY-poke', query: 'poke bowl', record: { name: 'Burrito bowl, NFS', brand: null }, expect: 'drop', source: 'PR #96 live sweep' },
  { id: 'FUZZY_IDENTITY-kind', query: 'kind bar', record: { name: 'Burger King Candy Bar Dessert', brand: 'Burger King' }, expect: 'drop', source: 'short dictionary word collision' },
);
const knownGaps = new Set<string>(
  (JSON.parse(readFileSync(join(__dirname, 'known-gaps.json'), 'utf8')) as Array<{ id: string }>).map((gap) => gap.id),
);

function toResult(record: CollisionCase['record']): FoodSearchResult {
  return {
    id: `corpus:${record.name}`,
    name: record.name,
    brand: record.brand,
    restaurant: null,
    sourceLabel: record.brand ? 'Brand verified' : 'USDA verified',
    sourceType: record.brand ? null : 'GENERIC_REFERENCE',
    sourceName: record.brand ? 'Open Food Facts' : 'USDA',
    providerId: record.brand ? 'open-food-facts' : 'usda-fdc',
    servingQuantity: 1,
    servingUnit: 'serving',
    calories: 200,
    protein: 5,
    carbs: 30,
    fat: 7,
    barcode: null,
    mealType: 'snack',
    confidenceScore: 0.9,
    estimated: false,
    needsReview: false,
    reason: null,
    sourceReusableMealId: null,
    items: [],
  };
}

function outcome(testCase: CollisionCase): CollisionCase['expect'] {
  const [kept] = gateFoodSearchResults([testCase.query], [toResult(testCase.record)]);
  if (!kept) return 'drop';
  return kept.needsReview ? 'flag' : 'keep';
}

describe('accuracy gate: brand collision corpus', () => {
  it('has a meaningful corpus', () => {
    expect(corpus.length).toBeGreaterThanOrEqual(200);
  });

  for (const testCase of corpus.filter((entry) => !knownGaps.has(entry.id))) {
    it(`${testCase.id}: "${testCase.query}" vs ${testCase.record.brand ?? 'generic'} "${testCase.record.name}" -> ${testCase.expect}`, () => {
      expect(outcome(testCase)).toBe(testCase.expect);
    });
  }

  it('known gaps are still real (remove fixed ones from known-gaps.json)', () => {
    const fixed = corpus.filter((entry) => knownGaps.has(entry.id) && outcome(entry) === entry.expect).map((entry) => entry.id);
    expect(fixed).toEqual([]);
  });
});
