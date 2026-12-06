import { expect, it, vi } from 'vitest';
import { allowPreviewUsdaRequest } from '@/lib/nutrition/providers/previewUsdaBudget';

const preview = { VERCEL_ENV: 'preview', VERCEL_GIT_COMMIT_SHA: 'a'.repeat(40) };

it('skips an uncached lookup immediately when a shared preview slot is unavailable', async () => {
  const reserve = vi.fn(async () => false);
  expect(await allowPreviewUsdaRequest(preview, reserve)).toBe(false);
  expect(reserve.mock.calls).toEqual([[preview.VERCEL_GIT_COMMIT_SHA]]);
});

it('fails closed without an identifiable preview or when database coordination fails', async () => {
  const reserve = vi.fn(async () => { throw new Error('test failure'); });
  expect(await allowPreviewUsdaRequest({ VERCEL_ENV: 'preview' }, reserve)).toBe(false);
  expect(reserve).not.toHaveBeenCalled();
  expect(await allowPreviewUsdaRequest(preview, reserve)).toBe(false);
});

it('leaves production alone and accepts an immediately available preview slot', async () => {
  const reserve = vi.fn(async () => true);
  expect(await allowPreviewUsdaRequest({ VERCEL_ENV: 'production' }, reserve)).toBe(true);
  expect(reserve).not.toHaveBeenCalled();
  expect(await allowPreviewUsdaRequest(preview, reserve)).toBe(true);
  expect(reserve).toHaveBeenCalledTimes(1);
});
