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
  const decisions: TrustDecision[] = response.items.map((item) => {
    const violations = uniqueViolations([
      ...checkPlausibility(item),
      ...(comparisons.some((candidate) => nutritionCandidatesConflict(response, candidate))
        ? [{ code: 'BASIS' as FoodFailureCode, reason: 'source_disagreement' }]
        : []),
    ]);
    const protectedLabel = item.confidence_label === 'Verified' || item.confidence_label === 'Matched';
    const shouldDemote = protectedLabel && violations.length > 0;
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
        ...(shouldDemote ? {
          confidence_label: 'Needs Review' as const,
          review_status: 'required' as const,
          review_reason: item.review_reason ?? foodTrustReason(firstCode ?? 'BASIS'),
          notes: [item.notes, item.review_reason ?? foodTrustReason(firstCode ?? 'BASIS')].filter(Boolean).join(' '),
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
