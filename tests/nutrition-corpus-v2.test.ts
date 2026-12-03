import { writeFileSync } from 'node:fs';
import { afterAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { z } from 'zod';

import { resolveFoodIntelligenceItem } from '@/lib/food-intelligence/engine';
import { resetFoodSearchCaches } from '@/lib/food-search';
import { buildProviderMealResponse } from '@/lib/nutrition/providers/providerNormalization';
import type { NutritionLookupProvider } from '@/lib/nutrition/types';
import fixture from './fixtures/nutrition-corpus-v2.json';

const codes = ['ID', 'VAR', 'PREP', 'BRAND', 'MOD', 'QTY', 'UNIT', 'BASIS', 'SPLIT', 'DROP', 'HALLUC', 'SUBST', 'MEM', 'ISO'] as const;
const categories = ['identity', 'variant', 'prep', 'brand', 'modifier', 'quantity', 'unit', 'basis', 'split', 'memory', 'outage', 'plausibility'] as const;
const positive = z.number().positive();
const corpus = z.object({
  version: z.literal('2.0.0'),
  cases: z.array(z.object({
    id: z.string().regex(/^[a-z][a-z0-9-]+$/),
    category: z.enum(categories),
    failure_code: z.enum(codes),
    severity: z.enum(['critical', 'major']),
    source: z.enum(['synthetic-structured', 'synthetic-commercial', 'synthetic-restaurant', 'usda-frozen']),
    query: z.string().min(1),
    providers: z.array(z.object({
      provider: z.enum(['catalog', 'usda', 'commercial', 'restaurant', 'ai']),
      name: z.string().min(1),
      brand: z.string().optional(),
      prep: z.string().optional(),
      basis: z.tuple([positive, z.string().min(1), positive.nullable()]),
      nutrition: z.tuple([z.number().nonnegative(), z.number().nonnegative(), z.number().nonnegative(), z.number().nonnegative()]),
      portions: z.array(z.tuple([positive, z.string().min(1), positive])).optional(),
      adversarial: z.literal(true).optional(),
    })).min(2),
    expected: z.discriminatedUnion('state', [
      z.object({ state: z.enum(['Verified', 'Matched']), name_includes: z.array(z.string()), name_excludes: z.array(z.string()).optional(), portion: z.tuple([positive, z.string()]), factor: positive.optional(), nutrition: z.tuple([z.number(), z.number(), z.number(), z.number()]), tolerance_pct: z.number().nonnegative().optional() }),
      z.object({ state: z.literal('Needs Review'), name_includes: z.array(z.string()), reason_code: z.union([z.enum(codes), z.enum(['PORTION', 'SOURCE_DISAGREE', 'BRAND_NOT_FOUND'])]) }),
      z.object({ state: z.literal('Estimated'), name_includes: z.array(z.string()) }),
      z.object({ state: z.literal('Clarify'), target: z.enum(['variant', 'prep', 'brand', 'item', 'portion']) }),
      z.object({ state: z.literal('Rejected') }),
    ]),
    expected_fail: z.boolean().optional(),
    expected_fail_note: z.string().optional(),
  })),
}).parse(fixture);

type ScoredCase = { id: string; category: string; failure_code: string; severity: string; source: string; passed: boolean; criticalSilentError: boolean; expected: unknown; actual: unknown };
const scores: ScoredCase[] = [];

function macroFacts([calories, protein, carbs, fat]: number[]) {
  return { calories, protein, carbs, fat };
}

function score(row: (typeof corpus.cases)[number], actual: Record<string, unknown> | null, clarification: boolean) {
  const expected = row.expected;
  if (expected.state === 'Clarify') return clarification;
  if (expected.state === 'Rejected') return actual === null;
  if (!actual) return false;
  const label = actual.confidence_label ?? 'Needs Review';
  if (label !== expected.state) return false;
  if ('name_includes' in expected) {
    const name = String(actual.food_name ?? '').toLowerCase();
    if (!expected.name_includes.every((part) => name.includes(part.toLowerCase()))) return false;
    if (expected.name_excludes?.some((part) => name.includes(part.toLowerCase()))) return false;
  }
  if (expected.state === 'Matched' || expected.state === 'Verified') {
    const values = [actual.calories, actual.protein, actual.carbs, actual.fat].map(Number);
    const tolerance = (expected.tolerance_pct ?? 1) / 100;
    if (values.some((value, index) => Math.abs(value - expected.nutrition[index]) > Math.max(0.01, Math.abs(expected.nutrition[index]) * tolerance))) return false;
    if (actual.quantity !== expected.portion[0] || String(actual.unit).toLowerCase() !== expected.portion[1].toLowerCase()) return false;
  }
  return true;
}

function breakdown(key: 'category' | 'failure_code' | 'severity' | 'source') {
  return Object.fromEntries([...new Set(scores.map((row) => row[key]))].sort().map((value) => {
    const rows = scores.filter((row) => row[key] === value);
    return [value, { total: rows.length, passed: rows.filter((row) => row.passed).length, failed: rows.filter((row) => !row.passed).length }];
  }));
}

describe('nutrition corpus v2 baseline', () => {
  beforeEach(resetFoodSearchCaches);

  it('has a broad, unique, adversarially paired food set', () => {
    expect(corpus.cases.length).toBeGreaterThanOrEqual(220);
    expect(new Set(corpus.cases.map(({ id }) => id)).size).toBe(corpus.cases.length);
    expect(new Set(corpus.cases.map(({ query }) => query.toLowerCase())).size).toBe(corpus.cases.length);
    for (const code of codes) expect(corpus.cases.filter((row) => row.failure_code === code).length, code).toBeGreaterThanOrEqual(10);
    for (const category of categories) expect(corpus.cases.some((row) => row.category === category), category).toBe(true);
    expect(corpus.cases.every((row) => row.providers.some((provider) => provider.adversarial))).toBe(true);
  });

  it.each(corpus.cases)('$category $failure_code $id', async (row) => {
    const lookup = vi.fn<NutritionLookupProvider['lookup']>();
    const provider: NutritionLookupProvider = {
      id: 'frozen-v2-fixture',
      lookup,
      searchCandidates: ({ normalizedQuery, mealType }) => row.providers.map((candidate, index) => {
        const [servingQuantity, servingUnit, servingWeightGrams] = candidate.basis;
        return buildProviderMealResponse({
          normalizedQuery,
          mealType,
          candidate: {
            providerId: candidate.provider,
            providerFoodId: `${row.id}-${index}`,
            name: candidate.name,
            brand: candidate.brand ?? null,
            servingQuantity,
            servingUnit,
            servingWeightGrams,
            nutrition: macroFacts(candidate.nutrition),
            sourceName: `Frozen ${candidate.provider} fixture`,
            confidence: candidate.adversarial ? 0.99 : 0.82,
            exactBrandMatch: Boolean(candidate.brand),
            exactRestaurantMatch: candidate.provider === 'restaurant',
          },
        });
      }).filter((response): response is NonNullable<typeof response> => response !== null),
    };
    const response = await resolveFoodIntelligenceItem({ query: row.query, mealType: 'lunch', origin: 'chat' }, {
      search: { providers: [provider], catalogFoods: [], ai: { resolveQuery: () => null, rankCandidates: () => null } },
    });
    const item = response?.items[0] ?? null;
    const actual = item ? {
      food_name: item.food_name, quantity: item.quantity, unit: item.unit,
      calories: item.calories, protein: item.protein, carbs: item.carbs, fat: item.fat,
      confidence_label: item.confidence_label, sourceId: item.sourceId,
      review_reason: item.review_reason, trust_violations: item.trust_violations,
    } : null;
    const passed = score(row, actual, Boolean(response?.needs_clarification));
    const criticalSilentError = !passed && row.severity === 'critical'
      && (actual?.confidence_label === 'Matched' || actual?.confidence_label === 'Verified');
    scores.push({ id: row.id, category: row.category, failure_code: row.failure_code, severity: row.severity, source: row.source, passed, criticalSilentError, expected: row.expected, actual });
    if (row.expected_fail) expect(row.expected_fail_note, `${row.id} must explain its baseline gap`).toBeTruthy();
    else expect(passed, `${row.query} | ${row.failure_code}`).toBe(true);
    expect(lookup).not.toHaveBeenCalled();
  });

  afterAll(() => {
    const output = process.env.NUTRITION_CORPUS_V2_REPORT;
    if (!output || scores.length !== corpus.cases.length) return;
    const passed = scores.filter((row) => row.passed).length;
    writeFileSync(output, `${JSON.stringify({ version: corpus.version, total: scores.length, passed, failed: scores.length - passed, accuracy: passed / scores.length, uniqueSemanticCases: scores.length, metamorphicVariants: 0, criticalSilentErrors: scores.filter((row) => row.criticalSilentError).length, byCategory: breakdown('category'), byFailureCode: breakdown('failure_code'), bySeverity: breakdown('severity'), bySource: breakdown('source'), cases: scores }, null, 2)}\n`);
  });
});
