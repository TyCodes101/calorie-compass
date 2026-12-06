import { expect, it, vi } from 'vitest';
import { allowPreviewUsdaRequest } from '@/lib/nutrition/providers/previewUsdaBudget';

const preview = { VERCEL_ENV: 'preview', VERCEL_GIT_COMMIT_SHA: 'a'.repeat(40) };

it('skips an uncached lookup immediately when a shared preview slot is unavailable', async () => {
  const reserve = vi.fn(async () => 2_000);
  expect(await allowPreviewUsdaRequest({ env: preview, reserve })).toBe(false);
  expect(reserve.mock.calls).toEqual([[preview.VERCEL_GIT_COMMIT_SHA]]);
});

it('fails closed without an identifiable preview or when database coordination fails', async () => {
  const reserve = vi.fn(async () => { throw new Error('test failure'); });
  expect(await allowPreviewUsdaRequest({ env: { VERCEL_ENV: 'preview' }, reserve })).toBe(false);
  expect(reserve).not.toHaveBeenCalled();
  expect(await allowPreviewUsdaRequest({ env: preview, reserve })).toBe(false);
});

it('leaves production alone and accepts an immediately available preview slot', async () => {
  const reserve = vi.fn(async () => 0);
  expect(await allowPreviewUsdaRequest({ env: { VERCEL_ENV: 'production' }, reserve })).toBe(true);
  expect(reserve).not.toHaveBeenCalled();
  expect(await allowPreviewUsdaRequest({ env: preview, reserve })).toBe(true);
  expect(reserve).toHaveBeenCalledTimes(1);
});

it('waits once for a near-term search slot and reserves again before sending', async () => {
  const reserve = vi.fn<() => Promise<number | null>>().mockResolvedValueOnce(10_000).mockResolvedValueOnce(0);
  const sleep = vi.fn(async () => {});
  expect(await allowPreviewUsdaRequest({ env: preview, reserve, waitForSlot: true, sleep })).toBe(true);
  expect(sleep).toHaveBeenCalledExactlyOnceWith(10_000);
  expect(reserve).toHaveBeenCalledTimes(2);
});

it.each([null, 10_001])('keeps search moving when the next slot is unavailable or distant (%s)', async (retryMs) => {
  const reserve = vi.fn(async () => retryMs);
  const sleep = vi.fn(async () => {});
  expect(await allowPreviewUsdaRequest({ env: preview, reserve, waitForSlot: true, sleep })).toBe(false);
  expect(sleep).not.toHaveBeenCalled();
  expect(reserve).toHaveBeenCalledTimes(1);
});