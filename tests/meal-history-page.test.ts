import { beforeEach, describe, expect, it, vi } from 'vitest';

import {
  buildMealHistoryWhere,
  decodeMealHistoryCursor,
  DEFAULT_HISTORY_PAGE_SIZE,
  encodeMealHistoryCursor,
  MAX_HISTORY_PAGE_SIZE,
  MealHistoryCursorError,
  parseMealHistoryPageRequest,
  splitMealHistoryPage,
} from '@/lib/meal-history-page';

const mocks = vi.hoisted(() => ({
  getCurrentUserWithProfile: vi.fn(),
  hasDatabaseConnectionString: vi.fn(() => true),
  findMany: vi.fn(),
  logWriteFailure: vi.fn(),
}));

vi.mock('@/lib/current-user', () => ({
  getCurrentUserWithProfile: mocks.getCurrentUserWithProfile,
  hasDatabaseConnectionString: mocks.hasDatabaseConnectionString,
}));

vi.mock('@/lib/prisma', () => ({ prisma: { meal: { findMany: mocks.findMany } } }));

vi.mock('@/lib/persistence', () => ({
  createPersistenceTraceId: () => 'trace-history',
  getDatabaseDebugInfo: () => ({}),
  getPersistenceErrorMessage: () => 'We could not save that meal right now.',
  isDatabaseWriteError: () => false,
  logWriteFailure: mocks.logWriteFailure,
}));

import { GET as getMeals } from '@/app/api/meals/route';

function meal(index: number, overrides: Partial<{ date: Date; createdAt: Date }> = {}) {
  const day = new Date(Date.UTC(2026, 11, 1));
  return {
    id: `meal-${String(index).padStart(3, '0')}`,
    userId: 'user-1',
    mealType: 'LUNCH',
    date: overrides.date ?? day,
    createdAt: overrides.createdAt ?? new Date(day.getTime() + index * 60_000),
    rawText: `Meal ${index}`,
    confidenceScore: 0.9,
    totalCalories: 400,
    totalProtein: 30,
    totalCarbs: 40,
    totalFat: 10,
    items: [],
  };
}

describe('meal history paging helpers', () => {
  it('round-trips a cursor', () => {
    const source = meal(3);
    const cursor = decodeMealHistoryCursor(encodeMealHistoryCursor(source));
    expect(cursor).toEqual({ date: source.date, createdAt: source.createdAt, id: source.id });
  });

  it.each(['', 'not-base64-json', Buffer.from('{"d":"nope","c":"nope","i":"x"}').toString('base64url'), Buffer.from('[]').toString('base64url'), 'a'.repeat(600)])(
    'rejects a malformed cursor %#',
    (raw) => {
      expect(() => decodeMealHistoryCursor(raw)).toThrow(MealHistoryCursorError);
    },
  );

  it('keeps the old page size when no limit is sent and caps large limits', () => {
    expect(parseMealHistoryPageRequest('https://app.test/api/meals')).toEqual({ limit: DEFAULT_HISTORY_PAGE_SIZE, cursor: null });
    expect(parseMealHistoryPageRequest('https://app.test/api/meals?limit=0').limit).toBe(DEFAULT_HISTORY_PAGE_SIZE);
    expect(parseMealHistoryPageRequest('https://app.test/api/meals?limit=abc').limit).toBe(DEFAULT_HISTORY_PAGE_SIZE);
    expect(parseMealHistoryPageRequest('https://app.test/api/meals?limit=5000').limit).toBe(MAX_HISTORY_PAGE_SIZE);
    expect(parseMealHistoryPageRequest('https://app.test/api/meals?limit=20').limit).toBe(20);
  });

  it('only ever scopes the query to the signed-in user', () => {
    const cursor = decodeMealHistoryCursor(encodeMealHistoryCursor(meal(1)));
    expect(buildMealHistoryWhere('user-1', null)).toEqual({ userId: 'user-1' });
    expect(buildMealHistoryWhere('user-1', cursor)).toMatchObject({ userId: 'user-1' });
  });

  it('returns a next cursor only when another page exists', () => {
    const rows = [meal(5), meal(4), meal(3)];
    expect(splitMealHistoryPage(rows, 3)).toEqual({ meals: rows, nextCursor: null });
    const page = splitMealHistoryPage(rows, 2);
    expect(page.meals).toHaveLength(2);
    expect(decodeMealHistoryCursor(page.nextCursor ?? '').id).toBe('meal-004');
  });
});

describe('GET /api/meals paging', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.hasDatabaseConnectionString.mockReturnValue(true);
    mocks.getCurrentUserWithProfile.mockResolvedValue({ id: 'user-1' });
  });

  it('serves the first page with a stable order and a cursor for older meals', async () => {
    mocks.findMany.mockResolvedValue(Array.from({ length: 51 }, (_, index) => meal(60 - index)));

    const response = await getMeals(new Request('https://app.test/api/meals'));
    const payload = await response.json();

    expect(response.status).toBe(200);
    expect(payload.meals).toHaveLength(50);
    expect(typeof payload.nextCursor).toBe('string');
    expect(mocks.findMany).toHaveBeenCalledWith(expect.objectContaining({
      where: { userId: 'user-1' },
      orderBy: [{ date: 'desc' }, { createdAt: 'desc' }, { id: 'desc' }],
      take: 51,
    }));
  });

  it('walks older pages without repeating meals that share a day', async () => {
    const all = Array.from({ length: 7 }, (_, index) => meal(7 - index));
    mocks.findMany.mockImplementation(async ({ where, take }: { where: { OR?: Array<Record<string, unknown>> }; take: number }) => {
      if (!where.OR) return all.slice(0, take);
      const createdBefore = (where.OR[1].createdAt as { lt: Date }).lt;
      return all.filter((row) => row.createdAt < createdBefore).slice(0, take);
    });

    const seen: string[] = [];
    let before: string | null = null;
    for (let guard = 0; guard < 5; guard += 1) {
      const url: string = `https://app.test/api/meals?limit=3${before ? `&before=${before}` : ''}`;
      const payload = await (await getMeals(new Request(url))).json();
      seen.push(...payload.meals.map((item: { id: string }) => item.id));
      before = payload.nextCursor;
      if (!before) break;
    }

    expect(seen).toEqual(all.map((row) => row.id));
  });

  it('answers a tampered cursor with a 400 and never queries', async () => {
    const response = await getMeals(new Request('https://app.test/api/meals?before=garbage'));
    expect(response.status).toBe(400);
    expect(await response.json()).toMatchObject({ code: 'MEAL_HISTORY_CURSOR_INVALID', error: expect.any(String) });
    expect(mocks.findMany).not.toHaveBeenCalled();
  });

  it('returns an empty page without a session', async () => {
    mocks.getCurrentUserWithProfile.mockResolvedValue(null);
    const payload = await (await getMeals(new Request('https://app.test/api/meals'))).json();
    expect(payload).toEqual({ meals: [], nextCursor: null });
  });
});
