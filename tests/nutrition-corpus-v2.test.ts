import { writeFileSync } from 'node:fs';
import { afterAll, beforeEach, describe, expect, it } from 'vitest';

import { resolveFoodIntelligenceItem } from '@/lib/food-intelligence/engine';
import { resetFoodSearchCaches, type FoodSearchAiClient } from '@/lib/food-search';
import { buildProviderMealResponse } from '@/lib/nutrition/providers/providerNormalization';
import type { NutritionLookupProvider } from '@/lib/nutrition/types';
import { corpusV2, type CorpusCase, type CorpusFood } from './fixtures/nutrition-corpus-v2';

/**
 * "Never the wrong food" gate.
 *
 * Passing rule per case: either the app shows the correct food, or it clearly says it is unsure
 * (Needs Review / Estimated / a clarifying question / no result). A wrong food labeled Matched or
 * Verified is a critical silent error, and the target is zero.
 *
 * Every case runs twice: once with the AI ranker unavailable and once with an adversarial ranker
 * that puts the distractors first, so the result can't depend on lucky ordering.
 */

type Mode = 'no-ai' | 'adversarial-ranker';
type Row = {
  id: string;
  code: CorpusCase['code'];
  mode: Mode;
  query: string;
  expected: string | null;
  shown: string | null;
  label: string | null;
  calories: number | null;
  confidentCorrect: boolean;
  criticalSilentError: boolean;
  basisError: boolean;
};

const rows: Row[] = [];
const confident = (label: string | null | undefined) => label === 'Matched' || label === 'Verified';

function provider(row: CorpusCase): NutritionLookupProvider {
  const foods: CorpusFood[] = [...row.distractors, ...(row.correct ? [row.correct] : [])];
  return {
    id: 'usda-fdc',
    lookup: () => null,
    searchCandidates: ({ normalizedQuery, mealType }) => foods.map(([name, quantity, unit, grams, calories, protein, carbs, fat], index) =>
      buildProviderMealResponse({
        normalizedQuery,
        mealType,
        candidate: {
          providerId: 'usda-fdc',
          providerFoodId: `${row.id}-${index}`,
          name,
          servingQuantity: quantity,
          servingUnit: unit,
          servingWeightGrams: grams,
          nutrition: { calories, protein, carbs, fat },
          sourceName: 'USDA FoodData Central',
          // Distractors look *more* confident than the right answer.
          confidence: row.correct && name === row.correct[0] ? 0.88 : 0.96,
        },
      })).filter((response): response is NonNullable<typeof response> => Boolean(response)),
  };
}

function aiClient(row: CorpusCase, mode: Mode): FoodSearchAiClient {
  if (mode === 'no-ai') return { resolveQuery: () => null, rankCandidates: () => null };
  const correctName = row.correct?.[0];
  return {
    resolveQuery: () => null,
    // @ts-expect-error The adversarial fixture supplies an ordering without the optional runtime ranking hints.
    rankCandidates: ({ candidates }) => ({
      orderedCandidateIds: [...candidates]
        .sort((left, right) => Number(left.name === correctName) - Number(right.name === correctName))
        .map((candidate) => candidate.id),
      shouldAskClarification: false,
      clarificationQuestion: null,
      reason: null,
    }),
  };
}

const runs = corpusV2.flatMap((row) => (['no-ai', 'adversarial-ranker'] as const).map((mode) => ({ ...row, mode })));

describe('nutrition corpus v2: never the wrong food', () => {
  beforeEach(resetFoodSearchCaches);

  it('has at least 220 unique cases', () => {
    expect(corpusV2.length).toBeGreaterThanOrEqual(220);
    expect(new Set(corpusV2.map((row) => row.id)).size).toBe(corpusV2.length);
  });

  it.each(runs)('$code $id ($mode)', async (row) => {
    const result = await resolveFoodIntelligenceItem({ query: row.query, mealType: 'lunch', origin: 'chat' }, {
      search: { providers: [provider(row)], catalogFoods: [], ai: aiClient(row, row.mode) },
    });
    const item = result?.items[0] ?? null;
    const label = item?.confidence_label ?? null;
    const shown = item?.food_name ?? null;
    const isCorrect = Boolean(row.correct && shown === row.correct[0]);
    const caloriesOff = isCorrect && typeof row.calories === 'number' && item
      ? Math.abs(item.calories - row.calories) > Math.max(1, row.calories * 0.02)
      : false;
    const record: Row = {
      id: row.id,
      code: row.code,
      mode: row.mode,
      query: row.query,
      expected: row.correct?.[0] ?? null,
      shown,
      label,
      calories: item?.calories ?? null,
      confidentCorrect: isCorrect && confident(label) && !caloriesOff,
      criticalSilentError: confident(label) && (!isCorrect || caloriesOff) && (result?.items.length ?? 0) > 0,
      basisError: confident(label) && caloriesOff,
    };
    rows.push(record);
    expect(record.criticalSilentError, `${row.query} -> ${shown} [${label}] (${row.mode}); expected ${record.expected ?? 'no confident match'}`).toBe(false);
  });

  afterAll(() => {
    const output = process.env.NUTRITION_CORPUS_REPORT;
    if (!output || rows.length !== runs.length) return;
    const byCode = Object.fromEntries([...new Set(rows.map((row) => row.code))].sort().map((code) => {
      const subset = rows.filter((row) => row.code === code);
      return [code, {
        runs: subset.length,
        criticalSilentErrors: subset.filter((row) => row.criticalSilentError).length,
        confidentCorrect: subset.filter((row) => row.confidentCorrect).length,
      }];
    }));
    const answerable = rows.filter((row) => row.expected);
    writeFileSync(output, `${JSON.stringify({
      cases: corpusV2.length,
      runs: rows.length,
      criticalSilentErrors: rows.filter((row) => row.criticalSilentError).length,
      basisErrors: rows.filter((row) => row.basisError).length,
      confidentCorrectRate: answerable.filter((row) => row.confidentCorrect).length / answerable.length,
      byCode,
      failures: rows.filter((row) => row.criticalSilentError),
      reviewInsteadOfCorrect: answerable.filter((row) => !row.confidentCorrect && !row.criticalSilentError),
    }, null, 2)}\n`);
  });
});
