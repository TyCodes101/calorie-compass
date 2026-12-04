import { beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({
  getCurrentUserWithProfile: vi.fn(),
  exportNativeAccountData: vi.fn(),
}));

vi.mock('@/lib/current-user', () => ({ getCurrentUserWithProfile: mocks.getCurrentUserWithProfile }));
vi.mock('@/lib/account-lifecycle', () => ({ exportNativeAccountData: mocks.exportNativeAccountData }));
vi.mock('@/lib/rate-limit/route', () => ({ guardRoute: vi.fn(async () => null) }));

import { GET } from '@/app/api/profile/export/route';

const get = () => GET(new Request('https://app.test/api/profile/export'));

describe('web data export', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("exports the caller's full account, the same data the app exports", async () => {
    mocks.getCurrentUserWithProfile.mockResolvedValue({ id: 'user-a', profile: null });
    mocks.exportNativeAccountData.mockResolvedValue({
      exportedAt: '2026-12-04T00:00:00.000Z',
      account: { userId: 'user-a' },
      meals: [{ id: 'meal-1' }],
      reusableMeals: [],
      dailyLogs: [],
      weightEntries: [{ id: 'w-1' }],
      authProviders: [],
    });

    const response = await get();
    const payload = await response.json();

    expect(response.status).toBe(200);
    expect(mocks.exportNativeAccountData).toHaveBeenCalledWith({ accountUserId: 'user-a' });
    expect(payload).toMatchObject({ formatVersion: 1, account: { userId: 'user-a' }, weightEntries: [{ id: 'w-1' }] });
    expect(response.headers.get('cache-control')).toContain('no-store');
    expect(response.headers.get('content-disposition')).toContain('macromesh-export-');
  });

  it('answers 401 without a session instead of a server error', async () => {
    mocks.getCurrentUserWithProfile.mockResolvedValue(null);

    const response = await get();

    expect(response.status).toBe(401);
    expect(mocks.exportNativeAccountData).not.toHaveBeenCalled();
  });

  it('answers 500 with a plain message when the export query fails', async () => {
    mocks.getCurrentUserWithProfile.mockResolvedValue({ id: 'user-a', profile: null });
    mocks.exportNativeAccountData.mockRejectedValue(new Error('connection reset'));

    const response = await get();
    const payload = await response.json();

    expect(response.status).toBe(500);
    expect(JSON.stringify(payload)).not.toContain('connection reset');
  });
});
