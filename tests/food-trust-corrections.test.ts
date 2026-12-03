import { beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({
  getCurrentUserWithProfile: vi.fn(),
  hasDatabaseConnectionString: vi.fn(() => true),
  findMany: vi.fn(async () => []),
}));

vi.mock('@/lib/current-user', () => ({
  getCurrentUserWithProfile: mocks.getCurrentUserWithProfile,
  hasDatabaseConnectionString: mocks.hasDatabaseConnectionString,
}));
vi.mock('@/lib/prisma', () => ({ prisma: { reusableMeal: { findMany: mocks.findMany } } }));
vi.mock('@/lib/persistence', () => ({ logWriteFailure: vi.fn(), logWriteStart: vi.fn(), logWriteSuccess: vi.fn() }));
vi.mock('@/lib/reusable-meals', async (importOriginal) => ({
  ...await importOriginal<typeof import('@/lib/reusable-meals')>(),
  createFavoriteMealTemplate: vi.fn(),
}));

import { getCustomFoods } from '@/lib/custom-foods';
import { assistantMemoryStorageKeyForScope, createEmptyAssistantMemory, parseAssistantMemory, rememberAssistantCorrection } from '@/lib/assistant-memory';
import { buildLoggerDraftFromMealRecord } from '@/lib/reusable-meals';

describe('food correction, memory, and user isolation', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.hasDatabaseConnectionString.mockReturnValue(true);
    mocks.findMany.mockResolvedValue([]);
  });

  it('does not promote one correction or a same-day retry into a preference', () => {
    const first = rememberAssistantCorrection(createEmptyAssistantMemory(), 'today I had it black', '2026-12-01T11:00:00.000Z');
    const retry = rememberAssistantCorrection(first, 'today I had it black', '2026-12-01T11:02:00.000Z');
    expect(first.commonCorrections).toHaveLength(0);
    expect(first.correctionSignals[0]?.count).toBe(1);
    expect(retry).toEqual(first);
    expect(retry.commonCorrections).toHaveLength(0);
    expect(retry.correctionSignals[0]?.lastUsedAt).toBe('2026-12-01T11:00:00.000Z');
  });

  it('promotes the same correction only after it repeats on another day', () => {
    const first = rememberAssistantCorrection(createEmptyAssistantMemory(), 'actually remove cheese', '2026-12-01T11:00:00.000Z');
    const second = rememberAssistantCorrection(first, 'actually remove cheese', '2026-12-02T11:00:00.000Z');
    expect(second.commonCorrections).toHaveLength(1);
    expect(second.commonCorrections[0]).toMatchObject({ count: 2, firstUsedAt: '2026-12-01T11:00:00.000Z', lastUsedAt: '2026-12-02T11:00:00.000Z' });
    expect(second.correctionSignals).toHaveLength(0);
    expect(rememberAssistantCorrection(second, 'actually remove cheese', '2026-12-02T14:00:00.000Z')).toEqual(second);
    const thirdDay = rememberAssistantCorrection(second, 'actually remove cheese', '2026-12-03T11:00:00.000Z');
    expect(thirdDay.commonCorrections[0]?.count).toBe(3);
  });

  it.each([
    'my usual coffee is oat milk',
    'I always prefer skim milk',
    'when I say shake I mean Fairlife',
  ])('records an explicit standing preference: %s', (text) => {
    const memory = rememberAssistantCorrection(createEmptyAssistantMemory(), text, '2026-12-03T12:00:00.000Z');
    expect(memory.commonCorrections).toHaveLength(1);
    expect(memory.commonCorrections[0]?.text).toBe(text);
    expect(memory.correctionSignals).toHaveLength(0);
  });

  it.each(['account-alpha', 'account-beta', 'guest-session-a', 'guest-session-b', 'user 1', 'user 2', '42', '84', 'guest-a', 'guest-b'])('creates a distinct memory namespace for %s', (scopeId) => {
    const otherScope = scopeId.includes('a') ? `${scopeId}-other` : `${scopeId}-other`;
    expect(assistantMemoryStorageKeyForScope(scopeId)).toContain(encodeURIComponent(scopeId));
    expect(assistantMemoryStorageKeyForScope(scopeId)).not.toBe(assistantMemoryStorageKeyForScope(otherScope));
  });

  it('keeps one account’s learned correction out of a second account memory', () => {
    const userA = rememberAssistantCorrection(createEmptyAssistantMemory(), 'my usual coffee is oat milk', '2026-12-03T12:00:00.000Z');
    const userB = createEmptyAssistantMemory();
    const storage = new Map([
      [assistantMemoryStorageKeyForScope('user-a'), JSON.stringify(userA)],
      [assistantMemoryStorageKeyForScope('user-b'), JSON.stringify(userB)],
    ]);
    const restoredA = parseAssistantMemory(storage.get(assistantMemoryStorageKeyForScope('user-a')));
    const restoredB = parseAssistantMemory(storage.get(assistantMemoryStorageKeyForScope('user-b')));
    expect(restoredA.commonCorrections).toHaveLength(1);
    expect(restoredB.commonCorrections).toHaveLength(0);
    expect(restoredB.correctionSignals).toHaveLength(0);
    expect(assistantMemoryStorageKeyForScope('user-a')).not.toBe(assistantMemoryStorageKeyForScope('user-b'));
  });

  it('queries custom foods only for the active user', async () => {
    mocks.getCurrentUserWithProfile.mockResolvedValueOnce({ id: 'user-a' }).mockResolvedValueOnce({ id: 'user-b' });
    await getCustomFoods();
    await getCustomFoods();
    expect(mocks.findMany).toHaveBeenNthCalledWith(1, expect.objectContaining({ where: expect.objectContaining({ userId: 'user-a' }) }));
    expect(mocks.findMany).toHaveBeenNthCalledWith(2, expect.objectContaining({ where: expect.objectContaining({ userId: 'user-b' }) }));
    expect(mocks.findMany.mock.calls[0]?.[0].where.userId).not.toBe(mocks.findMany.mock.calls[1]?.[0].where.userId);
  });

  it('keeps the saved item id and its nutrition basis when opening an edit draft', () => {
    const draft = buildLoggerDraftFromMealRecord({
      id: 'meal-1', mealType: 'LUNCH', items: [{
        id: 'food-item-1', foodName: 'Cooked rice', quantity: 1, unit: 'cup', calories: 205,
        protein: 4, carbs: 45, fat: 0, fiber: 1, sugar: 0, sodium: 2,
        notes: 'Internal nutrition basis: {"type":"per_serving","provider_quantity":1,"provider_unit":"cup","provider_weight_grams":158,"scale_factor":1,"base_nutrition":{"calories":205,"protein":4,"carbs":45,"fat":0,"fiber":1,"sugar":0,"sodium":2}}',
      }],
    });
    expect(draft.items[0]?.id).toBe('food-item-1');
    expect(draft.items[0]?.nutrition_basis?.provider_weight_grams).toBe(158);
    expect(draft.items[0]?.nutrition_basis?.base_nutrition.calories).toBe(205);
    expect(draft.items[0]?.notes).toBeNull();
  });
});
