import { normalizeParsedMealResponse } from '@/lib/ai/normalize';
import type { ParsedMealResponse } from '@/lib/ai/types';
import { nutritionCandidatesConflict } from '@/lib/nutrition/accuracyEngine';
import type { FoodSearchResponse, FoodSearchResult } from '@/lib/food-search';
import { checkPlausibility } from './plausibility';
import { foodTrustReason } from './reasons';
import type { FoodFailureCode, FoodTrustOptions, TrustDecision, TrustViolation } from './types';

function uniqueViolations(violations: TrustViolation[]) {
  return [...new Map(violations.map((violation) => [violation.code, violation])).values()];
}

export function enforceFoodTrust(response: ParsedMealResponse, options: FoodTrustOptions = {}): ParsedMealResponse {
  if (response.needs_clarification || response.items.length === 0) return response;
  const debugEnabled = process.env.FOOD_PIPELINE_DEBUG === '1';
  const comparisons = options.comparisonResponses ?? [];
  const responseMass = (item: ParsedMealResponse['items'][number]) => {
    const weight = item.nutrition_basis?.provider_weight_grams;
    const factor = item.nutrition_basis?.scale_factor;
    return weight && factor ? weight * factor : item.normalizedGrams;
  };
  const sourceDisagreement = comparisons.some((candidate) => {
    const leftMass = response.items[0] ? responseMass(response.items[0]) : null;
    const rightMass = candidate.items[0] ? responseMass(candidate.items[0]) : null;
    const equalMass = leftMass != null && rightMass != null
      && Math.abs(leftMass - rightMass) / Math.max(leftMass, rightMass) <= 0.05;
    return equalMass && nutritionCandidatesConflict(response, candidate);
  });
  const mealEnergyOutlier = response.items.length > 1 && response.totals.calories > 3_000
    && !/\b(?:\d+(?:\.\d+)?|half|one|two|three|four|five|six|dozen|couple)\b/i.test(options.userText ?? '');
  const decisions: TrustDecision[] = response.items.map((item) => {
    const violations = uniqueViolations([
      ...checkPlausibility(item, options.userText ?? item.original_user_text ?? item.matched_query ?? ''),
      ...(sourceDisagreement
        ? [{ code: 'SOURCE_DISAGREE' as const, reason: 'source_disagreement' }]
        : []),
      ...(mealEnergyOutlier ? [{ code: 'BASIS' as FoodFailureCode, reason: 'meal_energy_outlier' }] : []),
    ]);
    const shouldDemote = item.confidence_label !== 'Needs Review' && violations.length > 0;
    const firstCode = violations[0]?.code;
    const { trust_trace: priorTrace, ...itemWithoutTrace } = item;
    const trace = debugEnabled ? {
      action: shouldDemote ? 'demoted' as const : priorTrace?.action ?? 'passed' as const,
      failure_codes: violations.map(({ code }) => code),
      source: item.provider_used ?? item.source_name ?? null,
    } : undefined;
    return {
      action: shouldDemote ? 'demoted' : 'passed',
      violations,
      item: {
        ...itemWithoutTrace,
        ...(violations.length > 0 ? {
          confidence_label: 'Needs Review' as const,
          is_trusted: shouldDemote ? false : item.is_trusted,
          review_status: 'required' as const,
          review_reason: item.review_reason ?? foodTrustReason(firstCode ?? 'BASIS'),
          notes: (() => {
            const reason = item.review_reason ?? foodTrustReason(firstCode ?? 'BASIS');
            return item.notes?.includes(reason) ? item.notes : [item.notes, reason].filter(Boolean).join(' ');
          })(),
          trust_violations: [...new Set([...(item.trust_violations ?? []), ...violations.map(({ code }) => code)])],
        } : {}),
        ...(trace ? { trust_trace: trace } : {}),
      },
    } satisfies TrustDecision;
  });
  const normalized = normalizeParsedMealResponse({ ...response, items: decisions.map(({ item }) => item) });
  return normalized;
}

export function enforceFoodSearchResultTrust(result: FoodSearchResult, userText: string): FoodSearchResult {
  const parsed = normalizeParsedMealResponse({
    needs_clarification: false,
    clarifying_question: null,
    meal_type: result.mealType,
    confidence_score: result.confidenceScore,
    items: result.items,
  });
  const guarded = enforceFoodTrust(parsed, { userText });
  const reviewItem = guarded.items.find((item) => item.review_status === 'required');
  return {
    ...result,
    items: guarded.items,
    needsReview: result.needsReview || Boolean(reviewItem),
    reason: result.reason ?? reviewItem?.review_reason ?? null,
  };
}

export function enforceFoodSearchResponseTrust(response: FoodSearchResponse, userText: string): FoodSearchResponse {
  return { ...response, results: response.results.map((result) => enforceFoodSearchResultTrust(result, userText)) };
}
