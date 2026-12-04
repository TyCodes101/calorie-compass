import { beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({
  getCurrentUserWithProfile: vi.fn(),
  findFirst: vi.fn(),
  getDashboardData: vi.fn(),
}));

vi.mock('@/lib/current-user', () => ({
  getCurrentUserWithProfile: mocks.getCurrentUserWithProfile,
  hasDatabaseConnectionString: () => true,
}));

vi.mock('@/lib/prisma', () => ({
  prisma: {
    meal: { findFirst: mocks.findFirst },
    $connect: vi.fn(),
    $transaction: vi.fn(() => {
      throw new Error('A missing meal must never reach a write.');
    }),
  },
}));

vi.mock('@/lib/dashboard', () => ({ getDashboardData: mocks.getDashboardData }));
vi.mock('@/lib/rate-limit/route', () => ({ guardRoute: vi.fn(async () => null) }));

import { DELETE, PATCH } from '@/app/api/meals/[mealId]/route';

const params = (mealId: string) => ({ params: Promise.resolve({ mealId }) });

const validPatch = {
  meal_type: 'lunch',
  confidence_score: 0.9,
  items: [{
    food_name: 'Chicken bowl', quantity: 1, unit: 'bowl',
    calories: 600, protein: 40, carbs: 60, fat: 18, fiber: 6, sugar: 4, sodium: 900,
  }],
};

describe('meal edit and delete routes', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.getCurrentUserWithProfile.mockResolvedValue({ id: 'user-a', profile: null });
    mocks.findFirst.mockResolvedValue(null);
  });

  it("answers 404 when deleting a meal that isn't the caller's, scoped to the caller", async () => {
    const response = await DELETE(new Request('https://app.test/api/meals/meal-b', { method: 'DELETE' }), params('meal-b'));

    expect(response.status).toBe(404);
    expect(await response.json()).toMatchObject({ code: 'MEAL_NOT_FOUND', error: expect.any(String) });
    expect(mocks.findFirst).toHaveBeenCalledWith(expect.objectContaining({ where: { id: 'meal-b', userId: 'user-a' } }));
  });

  it("answers 404 when editing a meal that isn't the caller's, scoped to the caller", async () => {
    const response = await PATCH(new Request('https://app.test/api/meals/meal-b', {
      method: 'PATCH',
      body: JSON.stringify(validPatch),
    }), params('meal-b'));

    expect(response.status).toBe(404);
    expect(await response.json()).toMatchObject({ code: 'MEAL_NOT_FOUND' });
    expect(mocks.findFirst).toHaveBeenCalledWith(expect.objectContaining({ where: { id: 'meal-b', userId: 'user-a' } }));
  });

  it('still answers 400 for an invalid edit before looking anything up', async () => {
    const response = await PATCH(new Request('https://app.test/api/meals/meal-a', {
      method: 'PATCH',
      body: JSON.stringify({ ...validPatch, items: [] }),
    }), params('meal-a'));

    expect(response.status).toBe(400);
    expect(mocks.findFirst).not.toHaveBeenCalled();
  });
  it('answers 413 for an oversized edit body without reading it into a lookup', async () => {
    const padding = 'x'.repeat(200 * 1024);
    const response = await PATCH(new Request('https://app.test/api/meals/meal-a', {
      method: 'PATCH',
      body: JSON.stringify({ ...validPatch, notes: padding }),
    }), params('meal-a'));

    expect(response.status).toBe(413);
    expect(mocks.findFirst).not.toHaveBeenCalled();
  });

  it('rejects an edit with more than 100 items', async () => {
    const response = await PATCH(new Request('https://app.test/api/meals/meal-a', {
      method: 'PATCH',
      body: JSON.stringify({ ...validPatch, items: Array.from({ length: 101 }, () => validPatch.items[0]) }),
    }), params('meal-a'));

    expect(response.status).toBe(400);
    expect(mocks.findFirst).not.toHaveBeenCalled();
  });

  it('answers 400, not 500, for malformed edit JSON', async () => {
    const response = await PATCH(new Request('https://app.test/api/meals/meal-a', {
      method: 'PATCH',
      body: '{"meal_type":',
    }), params('meal-a'));

    expect(response.status).toBe(400);
    expect(mocks.findFirst).not.toHaveBeenCalled();
  });

  it('answers 400, not 500, for an edit with a date that is not a day', async () => {
    const response = await PATCH(new Request('https://app.test/api/meals/meal-a', {
      method: 'PATCH',
      body: JSON.stringify({ ...validPatch, date: 'garbage' }),
    }), params('meal-a'));

    expect(response.status).toBe(400);
    expect(mocks.findFirst).not.toHaveBeenCalled();
  });

  it('answers 404, not 500, when a second delete of the same meal loses the race', async () => {
    const { prisma } = await import('@/lib/prisma');
    const { Prisma } = await import('@prisma/client');
    mocks.findFirst.mockResolvedValue({ id: 'meal-a', date: new Date('2026-12-03T00:00:00Z'), rawText: 'egg' });
    vi.mocked(prisma.$transaction).mockImplementationOnce(() => {
      throw new Prisma.PrismaClientKnownRequestError('Record to delete does not exist.', { code: 'P2025', clientVersion: 'test' });
    });

    const response = await DELETE(new Request('https://app.test/api/meals/meal-a', { method: 'DELETE' }), params('meal-a'));

    expect(response.status).toBe(404);
    expect(await response.json()).toMatchObject({ code: 'MEAL_NOT_FOUND' });
  });

  it('answers 401 so the app re-bootstraps when the session behind an edit is gone', async () => {
    mocks.getCurrentUserWithProfile.mockResolvedValue(null);

    const response = await DELETE(new Request('https://app.test/api/meals/meal-a', { method: 'DELETE' }), params('meal-a'));

    expect(response.status).toBe(401);
    expect(await response.json()).toMatchObject({ code: 'SESSION_REQUIRED' });
  });
});
