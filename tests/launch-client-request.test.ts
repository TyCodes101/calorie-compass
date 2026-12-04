import { afterEach, describe, expect, it, vi } from 'vitest';
import { appFetch } from '@/lib/client-request';

describe('web request recovery', () => {
  afterEach(() => vi.unstubAllGlobals());

  it('can retry a temporary GET failure once', async () => {
    const fetch = vi.fn()
      .mockResolvedValueOnce(new Response(null, { status: 503 }))
      .mockResolvedValueOnce(new Response(null, { status: 200 }));
    vi.stubGlobal('fetch', fetch);
    expect((await appFetch('/api/dashboard')).status).toBe(200);
    expect(fetch).toHaveBeenCalledTimes(2);
  });

  it('shows the server response for a limited save without resending it', async () => {
    const fetch = vi.fn().mockResolvedValue(Response.json({ error: 'Try again later.' }, { status: 429 }));
    vi.stubGlobal('fetch', fetch);
    const response = await appFetch('/api/meals', { method: 'POST' });
    expect(response.status).toBe(429);
    expect(await response.json()).toEqual({ error: 'Try again later.' });
    expect(fetch).toHaveBeenCalledTimes(1);
  });

  it('classifies a dropped save without silently resending it', async () => {
    const fetch = vi.fn().mockRejectedValue(new TypeError('Failed to fetch'));
    vi.stubGlobal('fetch', fetch);
    await expect(appFetch('/api/meals', { method: 'POST' })).rejects.toMatchObject({ kind: 'network' });
    expect(fetch).toHaveBeenCalledTimes(1);
  });
});
