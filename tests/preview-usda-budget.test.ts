import { expect, it, vi } from 'vitest';
import { allowPreviewUsdaRequest } from '@/lib/nutrition/providers/previewUsdaBudget';

const preview = { VERCEL_ENV: 'preview', VERCEL_GIT_COMMIT_SHA: 'a'.repeat(40) };

it('reserves a shared preview slot, waits on contention, and refuses when still busy', async () => {
  const reserve = vi.fn(async () => false);
  const wait = vi.fn(async () => {});
  expect(await allowPreviewUsdaRequest(preview, reserve, wait)).toBe(false);
  expect(reserve.mock.calls).toEqual([[preview.VERCEL_GIT_COMMIT_SHA], [preview.VERCEL_GIT_COMMIT_SHA]]);
  expect(wait).toHaveBeenCalledWith(12_200);
});

it('fails closed without an identifiable preview or when database coordination fails', async () => {
  const reserve = vi.fn(async () => { throw new Error('test failure'); });
  expect(await allowPreviewUsdaRequest({ VERCEL_ENV: 'preview' }, reserve)).toBe(false);
  expect(reserve).not.toHaveBeenCalled();
  expect(await allowPreviewUsdaRequest(preview, reserve)).toBe(false);
});

it('leaves production alone and accepts an immediately available preview slot', async () => {
  const reserve = vi.fn(async () => true);
  const wait = vi.fn(async () => {});
  expect(await allowPreviewUsdaRequest({ VERCEL_ENV: 'production' }, reserve)).toBe(true);
  expect(reserve).not.toHaveBeenCalled();
  expect(await allowPreviewUsdaRequest(preview, reserve, wait)).toBe(true);
  expect(reserve).toHaveBeenCalledTimes(1);
  expect(wait).not.toHaveBeenCalled();
});
