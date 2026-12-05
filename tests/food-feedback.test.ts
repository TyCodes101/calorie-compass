import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { bucketKcal, foodKey, mealCorrectionEvents, queryHash, rungForSource } from '@/lib/nutrition/trust/feedback';
import { buildFeedbackDigest, isoWeek, renderFeedbackDigest } from '@/lib/nutrition/trust/feedbackDigest';

describe('feedback helpers', () => {
  it('keeps only a normalized food name, bucketed calories and a salted hash', () => {
    expect(foodKey("Chick-fil-A's Spicy Chicken Sandwiches")).toBe('chick fil spicy chicken sandwich');
    expect(bucketKcal(234)).toBe(230);
    expect(bucketKcal(-5)).toBe(0);
    expect(bucketKcal(1e9)).toBe(20000);
    expect(queryHash('Fairlife Core Power', 's')).toMatch(/^[0-9a-f]{16}$/);
    expect(queryHash('fairlife core power ', 's')).toBe(queryHash('Fairlife Core Power', 's'));
    expect(queryHash('fairlife', 's')).not.toBe(queryHash('fairlife', 't'));
  });

  it('maps sources to ladder rungs', () => {
    expect(rungForSource('AI_ESTIMATE')).toBe('ai_estimate');
    expect(rungForSource('OFFICIAL_RESTAURANT', "McDonald's")).toBe('restaurant_official');
    expect(rungForSource('GENERIC_REFERENCE', 'USDA FoodData Central')).toBe('usda_generic');
    expect(rungForSource('GENERIC_REFERENCE', 'Open Food Facts')).toBe('provider_generic');
    expect(rungForSource('GENERIC_REFERENCE', 'Saved from your correction')).toBe('user_correction');
  });

  it('records food swaps, portion changes and removed items from a meal edit', () => {
    const events = mealCorrectionEvents(
      [
        { food_name: 'Jersey Mike Turkey Sub', calories: 640, source_type: 'OFFICIAL_RESTAURANT' },
        { food_name: 'Rice', calories: 200, source_type: 'GENERIC_REFERENCE', source_name: 'USDA' },
        { food_name: 'Coke', calories: 140, source_type: 'AI_ESTIMATE' },
        { food_name: 'Water', calories: 0 },
      ],
      [
        { food_name: 'Mike and Ike candy', calories: 230 },
        { food_name: 'Rice', calories: 300 },
        { food_name: 'Coke', calories: 144 },
        { food_name: 'Water', calories: 0 },
      ],
    );
    expect(events).toEqual([
      { kind: 'food', path: 'server', label: 'verified', rung: 'restaurant_official', kcalBefore: 640, kcalAfter: 230, foodKeyBefore: 'jersey mike turkey sub', foodKeyAfter: 'mike and ike candie' },
      { kind: 'portion', path: 'server', label: 'verified', rung: 'usda_generic', kcalBefore: 200, kcalAfter: 300, foodKeyBefore: 'rice', foodKeyAfter: 'rice' },
    ]);
    expect(mealCorrectionEvents([{ food_name: 'Fries', calories: 300 }, { food_name: 'Burger', calories: 500 }], [{ food_name: 'Burger', calories: 500 }]))
      .toEqual([expect.objectContaining({ kind: 'delete', foodKeyBefore: 'frie', kcalBefore: 300, kcalAfter: 0 })]);
  });
});

describe('weekly digest', () => {
  const at = new Date('2026-12-07T12:00:00Z');
  const from = new Date('2026-11-30T12:00:00Z');

  it('ranks verified foods corrected by more than 20% as critical and drafts cases', () => {
    const digest = buildFeedbackDigest([
      { name: 'meal_corrected', occurredAt: at, props: { kind: 'portion', label: 'estimate', rung: 'ai_estimate', kcalBefore: 300, kcalAfter: 330, foodKeyBefore: 'oatmeal', foodKeyAfter: 'oatmeal' } },
      { name: 'meal_corrected', occurredAt: at, props: { kind: 'portion', label: 'verified', rung: 'branded_exact', kcalBefore: 150, kcalAfter: 230, foodKeyBefore: 'fairlife core power elite', foodKeyAfter: 'fairlife core power elite' } },
      { name: 'food_reported', occurredAt: at, props: { reason: 'wrong_food', label: 'estimate', rung: 'ai_estimate', foodKey: 'oatmeal' } },
      { name: 'food_report_note', occurredAt: at, props: { note: 'x' } },
      { name: 'app_open', occurredAt: at, props: {} },
    ], { from, to: at, mealsSavedByLabel: { verified: 20, estimate: 100 } });
    expect(digest.week).toBe('2026-50');
    expect(digest.totals).toEqual({ reports: 1, corrections: 2, notes: 1 });
    expect(digest.groups[0]).toMatchObject({ foodKey: 'fairlife core power elite', critical: true, medianDeltaKcal: 80 });
    expect(digest.groups[1]).toMatchObject({ foodKey: 'oatmeal', reports: 1, corrections: 1, reasons: { wrong_food: 1 } });
    expect(digest.correctionRateByLabel.verified).toEqual({ corrected: 1, saved: 20, rate: 0.05 });
    expect(digest.verifiedTooLoose).toBe(true);
    expect(digest.draftCases[0]).toMatchObject({ id: 'feedback-2026-50-1', query: 'fairlife core power elite', expect: null });
    const markdown = renderFeedbackDigest(digest);
    expect(markdown).toContain('identity gate is too loose');
    expect(markdown).toContain('| critical | fairlife core power elite | branded_exact |');
  });

  it('handles an empty week', () => {
    const digest = buildFeedbackDigest([], { from, to: at });
    expect(digest.groups).toEqual([]);
    expect(digest.verifiedTooLoose).toBe(false);
    expect(renderFeedbackDigest(digest)).toContain('No reports or corrections this week');
    expect(isoWeek(new Date('2027-01-01T00:00:00Z'))).toBe('2026-53');
  });
});

describe('POST /api/food-reports', () => {
  const create = vi.fn();
  beforeEach(() => {
    vi.resetModules();
    vi.stubEnv('DATABASE_URL', 'configured-in-storage-mock');
    create.mockReset().mockResolvedValue({});
    vi.doMock('@/lib/prisma', () => ({ prisma: { appEvent: { create } } }));
  });
  afterEach(() => {
    vi.unstubAllEnvs();
    vi.doUnmock('@/lib/prisma');
  });
  const post = (body: unknown) => new Request('http://localhost/api/food-reports', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'X-Vercel-Forwarded-For': '192.0.2.40' },
    body: JSON.stringify(body),
  });

  it('stores only the note fields and rejects anything else', async () => {
    const { POST } = await import('@/app/api/food-reports/route');
    const ok = await POST(post({ installId: 'EF74AEC5-51DE-42A0-80D4-3CC530F91234', path: 'chat', reason: 'wrong_calories', foodKey: 'pad thai', note: '  way more than 400  ', extra: 'secret' }));
    expect(ok.status).toBe(202);
    expect(create).toHaveBeenCalledWith({ data: expect.objectContaining({
      installId: 'ef74aec5-51de-42a0-80d4-3cc530f91234',
      name: 'food_report_note',
      props: { path: 'chat', reason: 'wrong_calories', foodKey: 'pad thai', note: 'way more than 400' },
    }) });
    for (const bad of [
      { installId: 'nope', path: 'chat', reason: 'other', foodKey: 'x', note: 'y' },
      { installId: 'ef74aec5-51de-42a0-80d4-3cc530f91234', path: 'chat', reason: 'other', foodKey: 'Pad Thai!', note: 'y' },
      { installId: 'ef74aec5-51de-42a0-80d4-3cc530f91234', path: 'chat', reason: 'other', foodKey: 'x', note: 'y'.repeat(201) },
    ]) expect((await POST(post(bad))).status).toBe(400);
  });
});
