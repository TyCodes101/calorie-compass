import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({
  cookies: vi.fn(),
  headers: vi.fn(),
  getUserForNativeSessionToken: vi.fn(),
  userFindFirst: vi.fn(),
  userFindUnique: vi.fn(),
  userCreateMany: vi.fn(),
  userUpdate: vi.fn(),
  profileCreateMany: vi.fn(),
  profileFindUnique: vi.fn(),
}));

vi.mock('next/headers', () => ({
  cookies: mocks.cookies,
  headers: mocks.headers,
}));

vi.mock('@/lib/auth/native-session', () => ({
  getUserForNativeSessionToken: mocks.getUserForNativeSessionToken,
}));

vi.mock('@/lib/prisma', () => ({
  prisma: {
    user: {
      findFirst: mocks.userFindFirst,
      findUnique: mocks.userFindUnique,
      createMany: mocks.userCreateMany,
      update: mocks.userUpdate,
    },
    userProfile: { createMany: mocks.profileCreateMany, findUnique: mocks.profileFindUnique },
  },
}));

import { getCurrentUserId, getCurrentUserWithProfile } from '@/lib/current-user';

const sessionId = '01234567-89ab-4def-89ab-012345678901';
const sessionEmail = sessionId + '@guest.caloriecompass.local';

describe('current-user isolation', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.stubEnv('DATABASE_URL', 'postgresql://configured-for-test');
    mocks.cookies.mockResolvedValue({ get: vi.fn(() => undefined) });
    mocks.headers.mockResolvedValue(new Headers({ 'x-forwarded-for': '192.0.2.127' }));
    mocks.getUserForNativeSessionToken.mockResolvedValue(null);
    mocks.userFindFirst.mockResolvedValue({ id: 'oldest-user' });
    mocks.userFindUnique.mockResolvedValue(null);
    mocks.userCreateMany.mockReset();
    mocks.userUpdate.mockReset();
  });
  afterEach(() => vi.unstubAllEnvs());

  it('never falls back to another database user without a session', async () => {
    await expect(getCurrentUserWithProfile()).resolves.toBeNull();
    await expect(getCurrentUserId()).resolves.toBeNull();
    expect(mocks.userFindFirst).not.toHaveBeenCalled();
  });

  it('creates a first-request guest with inserts that skip duplicates, so concurrent requests never conflict', async () => {
    const guest = { id: 'guest-user', name: 'Guest', email: sessionEmail, demo: true };
    const profile = { id: 'guest-profile', userId: guest.id };
    mocks.cookies.mockResolvedValue({ get: vi.fn(() => ({ value: sessionId })) });
    // The pre-check finds nothing; after the insert, the row is there.
    mocks.userFindUnique
      .mockResolvedValueOnce(null).mockResolvedValueOnce(null).mockResolvedValueOnce(null)
      .mockResolvedValue({ ...guest, profile: null });
    mocks.userCreateMany.mockResolvedValue({ count: 1 });
    mocks.profileCreateMany.mockResolvedValue({ count: 1 });
    mocks.profileFindUnique.mockResolvedValue(profile);

    const [first, second, id] = await Promise.all([
      getCurrentUserWithProfile(),
      getCurrentUserWithProfile(),
      getCurrentUserId(),
    ]);
    expect(first).toEqual({ ...guest, profile });
    expect(second).toEqual({ ...guest, profile });
    expect(id).toBe(guest.id);

    expect(mocks.userCreateMany).toHaveBeenCalledWith(expect.objectContaining({
      skipDuplicates: true,
      data: [expect.objectContaining({ email: sessionEmail, demo: true })],
    }));
    expect(mocks.profileCreateMany).toHaveBeenCalledWith(expect.objectContaining({
      skipDuplicates: true,
      data: [expect.objectContaining({ userId: guest.id })],
    }));
    expect(mocks.userFindFirst).not.toHaveBeenCalled();
    expect(mocks.userUpdate).not.toHaveBeenCalled();
  });

  it('does not swallow database errors while creating a guest', async () => {
    mocks.cookies.mockResolvedValue({ get: vi.fn(() => ({ value: sessionId })) });
    mocks.userCreateMany.mockRejectedValue(Object.assign(new Error('db down'), { code: 'P1001' }));

    await expect(getCurrentUserId()).rejects.toThrow('db down');
    expect(mocks.userCreateMany).toHaveBeenCalledTimes(1);
  });
});
