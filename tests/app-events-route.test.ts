import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({
  createMany: vi.fn(),
  deleteMany: vi.fn(),
  consume: vi.fn(),
}));

vi.mock('@/lib/prisma', () => ({ prisma: { appEvent: { createMany: mocks.createMany, deleteMany: mocks.deleteMany } } }));
vi.mock('@/lib/rate-limit/store', () => ({ sharedCounterStore: () => ({ consume: mocks.consume }) }));

const installed = 'ef74aec5-51de-42a0-80d4-3cc530f91234';
const now = new Date('2026-12-03T23:00:00.000Z');
const makeEvent = (name: string, props: unknown = {}, occurredAt = now.toISOString()) => ({ name, props, occurredAt });

function request(events: unknown[], ip = '192.0.2.19') {
  return new Request('http://localhost/api/events', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'X-Vercel-Forwarded-For': ip },
    body: JSON.stringify({ installId: installed, appVersion: '1.0', build: '7', events }),
  });
}

describe('launch event ingestion', () => {
  beforeEach(() => {
    vi.resetModules();
    vi.stubEnv('DATABASE_URL', 'configured-in-storage-mock');
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(now);
    mocks.createMany.mockReset().mockResolvedValue({ count: 1 });
    mocks.deleteMany.mockReset().mockResolvedValue({ count: 0 });
    mocks.consume.mockReset().mockResolvedValue(true);
  });

  afterEach(() => {
    vi.unstubAllEnvs();
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  it('drops unknown names and disallowed keys or values without echoing inputs', async () => {
    const { POST } = await import('@/app/api/events/route');
    const result = await POST(request([
      makeEvent('constructor'),
      makeEvent('user_text', 'private input'),
      { ...makeEvent('meal_saved', {
        isFirstMeal: true, source: 'quick_add', itemCountBucket: ['1'], edited: 'true', unexpected: 'private food',
      }), localDay: '2026-12-04' },
    ]));
    expect(result.status).toBe(202);
    expect(await result.json()).toEqual({ accepted: 1 });
    expect(mocks.createMany).toHaveBeenCalledWith({ data: [{
      installId: installed, name: 'meal_saved', platform: 'ios', appVersion: '1.0', build: '7', occurredAt: now,
      props: { isFirstMeal: true, source: 'quick_add', localDay: '2026-12-04' },
    }] });
  });

  it('accepts food feedback with only normalized names and calories to the nearest 10', async () => {
    const { POST } = await import('@/app/api/events/route');
    mocks.createMany.mockResolvedValue({ count: 2 });
    await POST(request([
      makeEvent('food_reported', {
        path: 'chat', reason: 'wrong_food', label: 'verified', rung: 'restaurant_official', sourceType: 'OFFICIAL_RESTAURANT',
        queryHash: '0123456789abcdef', foodKey: 'jersey mike turkey sub', message: 'I said mike and ikes',
      }),
      makeEvent('meal_corrected', {
        kind: 'portion', path: 'search', label: 'estimate', rung: 'ai_estimate', kcalBefore: 347, kcalAfter: 512.4,
        foodKeyBefore: 'Pad Thai', foodKeyAfter: 'pad thai',
      }),
      makeEvent('meal_corrected', { kind: 'delete' }),
    ]));
    const rows = mocks.createMany.mock.calls[0]![0].data;
    expect(rows[0].props).toEqual({
      path: 'chat', reason: 'wrong_food', label: 'verified', rung: 'restaurant_official', sourceType: 'OFFICIAL_RESTAURANT',
      queryHash: '0123456789abcdef', foodKey: 'jersey mike turkey sub',
    });
    expect(rows[1].props).toEqual({ kind: 'portion', path: 'search', label: 'estimate', rung: 'ai_estimate', kcalBefore: 350, kcalAfter: 510, foodKeyAfter: 'pad thai' });
    expect(rows[2].props).toEqual({ kind: 'delete' });
  });

  it('clamps client time and only keeps local dates near the clamped event', async () => {
    const { POST } = await import('@/app/api/events/route');
    await POST(request([{ ...makeEvent('app_open', { sessionMode: 'guest' }, '2000-01-01T00:00:00.000Z'), localDay: '2000-01-01' }]));
    expect(mocks.createMany).toHaveBeenCalledWith({ data: [expect.objectContaining({
      occurredAt: new Date('2026-12-02T23:00:00.000Z'), props: { sessionMode: 'guest' },
    })] });
  });

  it('returns bounded errors for oversized properties, batches and bodies', async () => {
    const { POST } = await import('@/app/api/events/route');
    for (const [large, status] of [
      [request([makeEvent('app_open', { unrelated: 'é'.repeat(1025) })]), 413],
      [request(Array.from({ length: 26 }, () => makeEvent('app_open'))), 400],
      [request([makeEvent('app_open', 'a'.repeat(65_536))]), 413],
    ] as const) {
      const response = await POST(large);
      expect(response.status).toBe(status);
      expect(await response.json()).toEqual({ error: expect.any(String) });
    }
    expect(mocks.createMany).not.toHaveBeenCalled();
  });

  it('enforces the per-install rate limit even as IP changes', async () => {
    const { POST } = await import('@/app/api/events/route');
    for (let n = 1; n <= 12; n++) expect((await POST(request([makeEvent('app_open')], '192.0.2.' + n))).status).toBe(202);
    const limited = await POST(request([makeEvent('app_open')], '192.0.2.24'));
    expect(limited.status).toBe(429);
    expect(await limited.json()).toMatchObject({ error: expect.any(String) });
    expect(limited.headers.get('Retry-After')).toBeTruthy();
  });

  it('fails open on a missing table and logs exactly one content-free message', async () => {
    const { POST } = await import('@/app/api/events/route');
    mocks.createMany.mockRejectedValue(new Error('P2021: missing table, private failure text'));
    const log = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    for (let n = 0; n < 2; n++) {
      const response = await POST(request([makeEvent('app_open', { private: 'never log this' })]));
      expect(response.status).toBe(202);
      expect(await response.json()).toEqual({ accepted: 0 });
    }
    expect(log.mock.calls).toEqual([['app_events.storage_unavailable']]);
  });

  it('uses a daily atomic retention latch and removes only events older than 400 days', async () => {
    const { POST } = await import('@/app/api/events/route');
    await POST(request([makeEvent('app_open')]));
    await POST(request([makeEvent('app_open')]));
    expect(mocks.consume).toHaveBeenCalledTimes(1);
    expect(mocks.consume).toHaveBeenCalledWith(expect.objectContaining({ key: 'app-events:retention:86400000', limit: 1 }));
    expect(mocks.deleteMany).toHaveBeenCalledExactlyOnceWith({ where: { createdAt: { lt: new Date(now.valueOf() - 400 * 86_400_000) } } });
    vi.setSystemTime(new Date(now.valueOf() + 86_400_000));
    mocks.consume.mockResolvedValue(false);
    await POST(request([makeEvent('app_open')]));
    expect(mocks.consume).toHaveBeenCalledTimes(2);
    expect(mocks.deleteMany).toHaveBeenCalledTimes(1);
  });
});
