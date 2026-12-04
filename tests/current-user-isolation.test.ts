import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({
  cookies: vi.fn(),
  headers: vi.fn(),
  getUserForNativeSessionToken: vi.fn(),
  userFindFirst: vi.fn(),
  userFindUnique: vi.fn(),
  userUpsert: vi.fn(),
  userUpdate: vi.fn(),
  profileUpsert: vi.fn(),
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
      upsert: mocks.userUpsert,
      update: mocks.userUpdate,
    },
    userProfile: { upsert: mocks.profileUpsert },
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
    mocks.userUpsert.mockReset();
    mocks.userUpdate.mockReset();
  });
  afterEach(() => vi.unstubAllEnvs());

  it('never falls back to another database user without a session', async () => {
    await expect(getCurrentUserWithProfile()).resolves.toBeNull();
    await expect(getCurrentUserId()).resolves.toBeNull();
    expect(mocks.userFindFirst).not.toHaveBeenCalled();
  });

  it('uses a database upsert for concurrent first-request guest creation', async () => {
    const guest = {
      id: 'guest-user',
      name: 'Guest',
      email: sessionEmail,
      demo: true,
    };
    mocks.cookies.mockResolvedValue({
      get: vi.fn(() => ({ value: sessionId })),
    });
    mocks.userUpsert.mockResolvedValue(guest);
    const profile = { id: 'guest-profile', userId: guest.id };
    mocks.profileUpsert.mockResolvedValue(profile);

    await expect(Promise.all([
      getCurrentUserWithProfile(),
      getCurrentUserWithProfile(),
      getCurrentUserId(),
    ])).resolves.toEqual([{ ...guest, profile }, { ...guest, profile }, guest.id]);

    expect(mocks.userUpsert).toHaveBeenCalledTimes(3);
    expect(mocks.userUpsert).toHaveBeenCalledWith(expect.objectContaining({
      where: { email: sessionEmail },
      update: {},
    }));
    expect(mocks.userFindFirst).not.toHaveBeenCalled();
    expect(mocks.userUpdate).not.toHaveBeenCalled();
    expect(mocks.profileUpsert).toHaveBeenCalledTimes(2);
    expect(mocks.profileUpsert).toHaveBeenCalledWith(expect.objectContaining({
      where: { userId: guest.id }, update: {},
    }));
  });

  it('retries a guest upsert that lost a unique-constraint race instead of failing the request', async () => {
    const guest = { id: 'guest-user', name: 'Guest', email: sessionEmail, demo: true };
    const profile = { id: 'guest-profile', userId: guest.id };
    mocks.cookies.mockResolvedValue({ get: vi.fn(() => ({ value: sessionId })) });
    const conflict = Object.assign(new Error('Unique constraint failed on the fields: (`email`)'), { code: 'P2002' });
    mocks.userUpsert.mockRejectedValueOnce(conflict).mockResolvedValue(guest);
    mocks.profileUpsert.mockRejectedValueOnce(Object.assign(new Error('conflict'), { code: 'P2002' })).mockResolvedValue(profile);

    await expect(getCurrentUserWithProfile()).resolves.toEqual({ ...guest, profile });
    expect(mocks.userUpsert).toHaveBeenCalledTimes(2);
    expect(mocks.profileUpsert).toHaveBeenCalledTimes(2);
  });

  it('does not retry non-conflict database errors', async () => {
    mocks.cookies.mockResolvedValue({ get: vi.fn(() => ({ value: sessionId })) });
    mocks.userUpsert.mockRejectedValue(Object.assign(new Error('db down'), { code: 'P1001' }));

    await expect(getCurrentUserId()).rejects.toThrow('db down');
    expect(mocks.userUpsert).toHaveBeenCalledTimes(1);
  });
});
