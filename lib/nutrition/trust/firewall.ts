import { normalizeParsedMealResponse } from '@/lib/ai/normalize';
import type { ParsedMealResponse } from '@/lib/ai/types';
import { nutritionCandidatesConflict } from '@/lib/nutrition/accuracyEngine';
import type { FoodSearchResponse, FoodSearchResult } from '@/lib/food-search';
import { recordFoodTrustDecisions } from '@/lib/ai/foodPipelineTrace';
import { checkPlausibility } from './plausibility';
import { buildFoodIntentSpec } from './intentSpec';
import { checkIdentity } from './identityGate';
import { foodTrustReason } from './reasons';
import { checkPreparation } from './prepState';
import { checkUnitAndBasis } from './unitGate';
import type { FoodFailureCode, FoodTrustOptions, TrustDecision, TrustViolation } from './types';

function uniqueViolations(violations: TrustViolation[]) {
  return [...new Map(violations.map((violation) => [violation.code, violation])).values()];
}

function isNonFoodFollowUp(text: string) {
  const normalized = text.trim().toLowerCase().replace(/[.!?]+$/, '');
  return /^(?:yes|yeah|yep|yup|no|okay|ok|sure|save|undo|cancel|nvm|never mind|thanks|thank you)$/.test(normalized)
    || /^(?:why|how many|what about|what is|what's|tell me|recommend|suggest)\b/i.test(normalized);
}

export function enforceFoodTrust(response: ParsedMealResponse, options: FoodTrustOptions = {}): ParsedMealResponse {
  if (response.needs_clarification || response.items.length === 0) return response;
  if (options.userText && isNonFoodFollowUp(options.userText) && !options.spec) return response;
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
    const matchedText = item.matched_query;
    const originalText = item.original_user_text ?? options.userText;
    const hasIntentContext = Boolean(options.spec || matchedText || originalText);
    let userText = matchedText ?? originalText ?? '';
    let spec = options.spec ?? (hasIntentContext ? buildFoodIntentSpec(userText) : null);
    let identityViolations: TrustViolation[] = spec
      ? checkIdentity(spec, item, options.userText ?? item.original_user_text ?? undefined)
      : [{ code: 'ID', reason: 'identity_context_missing' }];
    if (!options.spec && matchedText && originalText && matchedText !== originalText) {
      const matchedIdentityViolations = identityViolations;
      if (matchedIdentityViolations.some(({ code }) => code === 'ID')) {
        const originalSpec = buildFoodIntentSpec(originalText);
        if (!checkIdentity(originalSpec, item, options.userText ?? item.original_user_text ?? undefined).some(({ code }) => code === 'ID')) {
          userText = originalText;
          spec = originalSpec;
          identityViolations = checkIdentity(spec, item, options.userText ?? item.original_user_text ?? undefined);
        }
      }
    }
    const violations = uniqueViolations([
      ...identityViolations,
      ...(spec ? checkPreparation(spec, item, options.userText ?? item.original_user_text ?? '') : []),
      ...(spec ? checkUnitAndBasis(spec, item, options.userText ?? item.original_user_text ?? '') : []),
      ...checkPlausibility(item, options.userText ?? item.original_user_text ?? item.matched_query ?? ''),
      ...(sourceDisagreement
        ? [{ code: 'SOURCE_DISAGREE' as const, reason: 'source_disagreement' }]
        : []),
      ...(mealEnergyOutlier ? [{ code: 'BASIS' as FoodFailureCode, reason: 'meal_energy_outlier' }] : []),
    ]);
    const rejectsCandidate = violations.some(({ code, reason }) =>
      (code === 'ID' && reason !== 'identity_context_missing')
      || (code === 'PREP' && /^(?:prep_conflict|oatmeal_is_cooked_not_dry|dry_candidate_for_as_eaten_food|raw_candidate_for_as_eaten_food)/.test(reason)));
    const shouldDemote = !rejectsCandidate && item.confidence_label !== 'Needs Review' && violations.length > 0;
    const firstCode = violations[0]?.code;
    const { trust_trace: priorTrace, ...itemWithoutTrace } = item;
    const trace = debugEnabled ? {
      action: shouldDemote ? 'demoted' as const : priorTrace?.action ?? 'passed' as const,
      failure_codes: violations.map(({ code }) => code),
      source: item.provider_used ?? item.source_name ?? null,
    } : undefined;
    return {
      action: rejectsCandidate ? 'rejected' : shouldDemote ? 'demoted' : 'passed',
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
  if (options.trace) {
    recordFoodTrustDecisions(options.trace, decisions.map(({ action, item, violations }) => ({
      failure_codes: violations.map(({ code }) => code),
      action,
      source: item.provider_used ?? item.source_type ?? null,
    })));
  }
  const rejectedCandidate = decisions.some(({ action }) => action === 'rejected');
  const safeItems = decisions.filter(({ action }) => action !== 'rejected').map(({ item }) => item);
  const normalized = normalizeParsedMealResponse({
    ...response,
    needs_clarification: rejectedCandidate || response.needs_clarification,
    clarifying_question: rejectedCandidate
      ? 'I could not confirm that exact food. What food and portion should I use?'
      : response.clarifying_question,
    items: safeItems,
  });
  return normalized;
}

export function enforceFoodSearchResultTrust(result: FoodSearchResult, userText: string): FoodSearchResult | null {
  const parsed = normalizeParsedMealResponse({
    needs_clarification: false,
    clarifying_question: null,
    meal_type: result.mealType,
    confidence_score: result.confidenceScore,
    items: result.items,
  });
  const guarded = enforceFoodTrust(parsed, { userText });
  if (result.items.length > 0 && guarded.needs_clarification && guarded.items.length === 0) return null;
  const reviewItem = guarded.items.find((item) => item.review_status === 'required');
  return {
    ...result,
    items: guarded.items,
    needsReview: result.needsReview || Boolean(reviewItem),
    reason: result.reason ?? reviewItem?.review_reason ?? null,
  };
}

export function enforceFoodSearchResponseTrust(response: FoodSearchResponse, userText: string): FoodSearchResponse {
  const results: FoodSearchResult[] = [];
  let clarificationQuestion = response.clarificationQuestion;
  for (const result of response.results) {
    const guarded = enforceFoodSearchResultTrust(result, userText);
    if (!guarded) {
      clarificationQuestion ??= 'I could not confirm that exact food. What food and portion should I use?';
      continue;
    }
    results.push(guarded);
  }
  return { ...response, results, clarificationQuestion };
}
