import { afterEach, describe, expect, it, vi } from 'vitest';

import { normalizeParsedMealResponse } from '@/lib/ai/normalize';
import type { ParsedFoodItem, ParsedMealResponse } from '@/lib/ai/types';
import { enforceFoodTrust } from '@/lib/nutrition/trust/firewall';
import { createFoodPipelineTrace, logFoodPipelineTrace } from '@/lib/ai/foodPipelineTrace';
import { foodFailureCodes } from '@/lib/nutrition/trust/types';
import { foodTrustReason } from '@/lib/nutrition/trust/reasons';

function response(item: Partial<ParsedFoodItem> = {}): ParsedMealResponse {
  return normalizeParsedMealResponse({
    needs_clarification: false,
    clarifying_question: null,
    meal_type: 'lunch',
    confidence_score: 0.9,
    items: [{
      food_name: 'Cooked chicken breast', quantity: 1, unit: 'serving', calories: 200,
      protein: 30, carbs: 0, fat: 7, fiber: 0, sugar: 0, sodium: 80,
      confidence_label: 'Matched', is_trusted: true, source_type: 'GENERIC_REFERENCE',
      source_name: 'Frozen test record', provider_used: 'synthetic', sourceId: 'chicken-1',
      original_user_text: 'chicken breast',
      normalizedGrams: 100,
      nutrition_basis: {
        type: 'per_serving', provider_quantity: 1, provider_unit: 'serving',
        provider_weight_grams: 100, scale_factor: 1,
        base_nutrition: { calories: 200, protein: 30, carbs: 0, fat: 7, fiber: 0, sugar: 0, sodium: 80 },
      },
      ...item,
    }],
  });
}

describe('food trust firewall', () => {
  afterEach(() => vi.unstubAllEnvs());

  it('preserves clean items, their source facts, basis, and order', () => {
    const first = response().items[0];
    const second = response({ food_name: 'Cooked broccoli', sourceId: 'broccoli-1', original_user_text: 'broccoli' }).items[0];
    const input = normalizeParsedMealResponse({
      needs_clarification: false, clarifying_question: null, meal_type: 'lunch', confidence_score: 0.9,
      items: [first, second],
    });
    const guarded = enforceFoodTrust(input, { userText: 'chicken and broccoli' });
    expect(guarded.items).toEqual(input.items);
    expect(guarded.items.map((item) => item.sourceId)).toEqual(['chicken-1', 'broccoli-1']);
    expect(guarded.items[0]?.nutrition_basis).toEqual(input.items[0]?.nutrition_basis);
  });

  it('demotes implausible trusted nutrition and explains the review', () => {
    const guarded = enforceFoodTrust(response({ calories: 5_000, protein: 200, fat: 200 }), { userText: 'chicken breast' });
    expect(guarded.items[0]?.confidence_label).toBe('Needs Review');
    expect(guarded.items[0]?.review_status).toBe('required');
    expect(guarded.items[0]?.review_reason).toMatch(/nutrition values look inconsistent/i);
    expect(guarded.items[0]?.trust_violations).toContain('BASIS');
  });

  it('never promotes a label when checking a violated item', () => {
    for (const label of ['Verified', 'Matched', 'Estimated', 'Needs Review'] as const) {
      const guarded = enforceFoodTrust(response({
        confidence_label: label,
        source_type: null,
        is_trusted: false,
        calories: 5_000,
        fat: 200,
      }));
      expect(guarded.items[0]?.confidence_label).not.toBe('Verified');
      expect(guarded.items[0]?.confidence_label).not.toBe('Matched');
      expect(guarded.items[0]?.confidence_label).toBe('Needs Review');
    }
  });

  it('is idempotent after a trusted item is demoted', () => {
    const once = enforceFoodTrust(response({ calories: 5_000, fat: 200 }), { userText: 'chicken breast' });
    const twice = enforceFoodTrust(once, { userText: 'chicken breast' });
    expect(twice).toEqual(once);
  });

  it('keeps detailed traces hidden unless pipeline debug is enabled', () => {
    const withTrace = response({
      trust_trace: { action: 'passed', failure_codes: [], source: 'synthetic' },
    });
    expect(enforceFoodTrust(withTrace).items[0]).not.toHaveProperty('trust_trace');
    vi.stubEnv('FOOD_PIPELINE_DEBUG', '1');
    expect(enforceFoodTrust(response()).items[0]?.trust_trace).toEqual({ action: 'passed', failure_codes: [], source: 'synthetic' });
  });

  it('records sanitized trust decisions only in debug logs and keeps reason copy short', () => {
    const trace = createFoodPipelineTrace();
    const rawUserText = 'private meal text should not be recorded';
    const log = vi.spyOn(console, 'info').mockImplementation(() => undefined);
    enforceFoodTrust(response({ calories: 5_000, fat: 200 }), { userText: rawUserText, trace });
    expect(trace.trustDecisions).toEqual([{ failure_codes: ['BASIS'], action: 'demoted', source: 'synthetic' }]);
    expect(JSON.stringify(trace)).not.toContain(rawUserText);
    logFoodPipelineTrace(trace);
    expect(log).not.toHaveBeenCalled();
    vi.stubEnv('FOOD_PIPELINE_DEBUG', '1');
    logFoodPipelineTrace(trace);
    expect(log).toHaveBeenCalledTimes(1);
    expect(String(log.mock.calls[0]?.[1])).not.toContain(rawUserText);
    expect(foodFailureCodes.every((code) => foodTrustReason(code).length <= 80)).toBe(true);
    log.mockRestore();
  });

  it('demotes a trusted candidate when a same-identity source disagrees', () => {
    const primary = response();
    const disagreeing = response({ calories: 600, protein: 40, fat: 40 });
    const guarded = enforceFoodTrust(primary, { comparisonResponses: [disagreeing] });
    expect(guarded.items[0]?.confidence_label).toBe('Needs Review');
    expect(guarded.items[0]?.trust_violations).toContain('SOURCE_DISAGREE');
  });
});
