import { writeFileSync } from 'node:fs';
import { isDeepStrictEqual } from 'node:util';
import { afterAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { z } from 'zod';

import { resolveFoodIntelligenceItem } from '@/lib/food-intelligence/engine';
import { resetFoodSearchCaches } from '@/lib/food-search';
import { buildProviderMealResponse } from '@/lib/nutrition/providers/providerNormalization';
import type { NutritionLookupProvider } from '@/lib/nutrition/types';
import fixture from './fixtures/nutrition-corpus-v1.json';

const positive = z.number().positive();
const unit = z.string().min(1);
const nutrient = z.number().nonnegative();
const macros = z.tuple([nutrient, nutrient, nutrient, nutrient]);
const corpus = z.object({
  version: z.literal('1.0.0'),
  cases: z.array(z.object({
    id: z.string().regex(/^[a-z][a-z0-9-]+$/),
    category: z.enum(['mass-conversion', 'count', 'household', 'unsupported-conversion', 'identity']),
    source: z.enum(['synthetic-commercial', 'synthetic-structured']),
    severity: z.enum(['critical', 'major']),
    query: unit,
    name: unit,
    distractor: unit.optional(),
    basis: z.tuple([positive, unit, positive.nullable()]),
    reference: macros,
    expected: z.object({
      portion: z.tuple([positive, unit]),
      factor: positive,
      nutrition: macros,
    }).nullable(),
  })).length(12),
}).parse(fixture);

function facts([calories, protein, carbs, fat]: z.infer<typeof macros>) {
  return { calories, protein, carbs, fat };
}

type Result = {
  id: string;
  category: string;
  severity: string;
  source: string;
  passed: boolean;
  criticalSilentError: boolean;
  expected: unknown;
  actual: unknown;
};

const results: Result[] = [];

function count(rows: Result[]) {
  return { total: rows.length, passed: rows.filter((row) => row.passed).length };
}

function breakdown(key: 'category' | 'severity' | 'source') {
  return Object.fromEntries([...new Set(results.map((row) => row[key]))].sort()
    .map((value) => [value, count(results.filter((row) => row[key] === value))]));
}

describe('nutrition corpus v1', () => {
  beforeEach(resetFoodSearchCaches);

  it('keeps stable unique case IDs and distinct scenario keys across required categories', () => {
    expect(new Set(corpus.cases.map(({ id }) => id)).size).toBe(corpus.cases.length);
    expect(new Set(corpus.cases.map(({ query }) => query.trim().toLowerCase())).size).toBe(corpus.cases.length);
    expect(new Set(corpus.cases.map(({ name, basis, category }) => JSON.stringify([name, basis, category]))).size).toBe(corpus.cases.length);
    expect(Object.fromEntries(Object.entries(Object.groupBy(corpus.cases, (row) => row.category))
      .map(([key, rows]) => [key, rows?.length]))).toEqual({
      'mass-conversion': 4, count: 2, household: 2, 'unsupported-conversion': 2, identity: 2,
    });
  });

  it.each(corpus.cases)('$category $id', async (row) => {
    const [servingQuantity, servingUnit, servingWeightGrams] = row.basis;
    const lookup = vi.fn<NutritionLookupProvider['lookup']>(({ normalizedQuery, mealType }) =>
      buildProviderMealResponse({
        normalizedQuery, mealType,
        candidate: {
          providerId: row.source, providerFoodId: row.id, name: row.name,
          servingQuantity, servingUnit, servingWeightGrams,
          nutrition: facts(row.reference),
          sourceName: 'Synthetic corpus v1 label', confidence: 0.89,
        },
      }));
    const distractor: NutritionLookupProvider = {
      id: 'synthetic-distractor',
      lookup: ({ normalizedQuery, mealType }) => buildProviderMealResponse({
        normalizedQuery, mealType,
        candidate: {
          providerId: 'synthetic-distractor', providerFoodId: 'conflicting-preparation',
          name: row.distractor ?? '', servingQuantity, servingUnit, servingWeightGrams,
          nutrition: facts(row.reference), sourceName: 'Synthetic corpus v1 distractor', confidence: 0.99,
        },
      }),
    };
    const provider: NutritionLookupProvider = { id: row.source, lookup };
    const result = await resolveFoodIntelligenceItem({ query: row.query, mealType: 'lunch', origin: 'chat' }, {
      search: {
        providers: row.distractor ? [distractor, provider] : [provider],
        catalogFoods: [],
        ai: { resolveQuery: () => null, rankCandidates: () => null },
      },
    });
    const item = result?.items[0];
    const expected = row.expected ? {
      count: 1, name: row.name, sourceId: row.id, provider: row.source, label: 'Matched',
      portion: row.expected.portion, factor: row.expected.factor,
      basis: [servingQuantity, servingUnit, servingWeightGrams === null ? null : Number(servingWeightGrams.toFixed(2))],
      nutrition: row.expected.nutrition, totals: row.expected.nutrition,
    } : null;
    const actual = item && result ? {
      count: result.items.length, name: item.food_name, sourceId: item.sourceId,
      provider: item.provider_used, label: item.confidence_label,
      portion: [item.quantity, item.unit], factor: item.nutrition_basis?.scale_factor,
      basis: [item.nutrition_basis?.provider_quantity, item.nutrition_basis?.provider_unit, item.nutrition_basis?.provider_weight_grams],
      nutrition: [item.calories, item.protein, item.carbs, item.fat],
      totals: [result.totals.calories, result.totals.protein, result.totals.carbs, result.totals.fat],
    } : null;
    const passed = isDeepStrictEqual(actual, expected) && lookup.mock.calls.length > 0;
    results.push({
      id: row.id, category: row.category, severity: row.severity, source: row.source,
      passed, criticalSilentError: !passed && row.severity === 'critical'
        && (item?.confidence_label === 'Matched' || item?.confidence_label === 'Verified'),
      expected, actual,
    });
    expect(lookup, row.id).toHaveBeenCalled();
    expect(actual, `${row.query} | ${row.source} | ${row.severity} | npm run accuracy:nutrition -- -t ${row.id}`).toEqual(expected);
  });

  afterAll(() => {
    const output = process.env.NUTRITION_CORPUS_REPORT;
    if (!output || results.length !== corpus.cases.length) return;
    const summary = count(results);
    writeFileSync(output, `${JSON.stringify({
      version: corpus.version, ...summary, failed: summary.total - summary.passed,
      accuracy: summary.passed / summary.total, uniqueSemanticCases: results.length, metamorphicVariants: 0,
      criticalSilentErrors: results.filter((row) => row.criticalSilentError).length,
      byCategory: breakdown('category'), bySeverity: breakdown('severity'), bySource: breakdown('source'),
      cases: results,
    }, null, 2)}\n`);
  });
});
