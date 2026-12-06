const intervalMs = 12_200;
const deploymentLimit = 390;
const maxSearchWaitMs = 10_000;
const sharedKey = 'preview-nutrition:usda-pacing';

export async function allowPreviewUsdaRequest({
  env = process.env as Readonly<Record<string, string | undefined>>,
  reserve = reserveFromPreview,
  waitForSlot = false,
  sleep = (ms: number): Promise<unknown> => new Promise((resolve) => setTimeout(resolve, ms)),
} = {}) {
  if (env.VERCEL_ENV !== 'preview') return true;
  const commit = env.VERCEL_GIT_COMMIT_SHA;
  if (!commit || !/^[a-f0-9]{40}$/.test(commit)) return false;

  try {
    const retry = await reserve(commit);
    if (retry === 0) return true;
    if (!waitForSlot || retry === null || retry > maxSearchWaitMs) return false;
    await sleep(retry);
    return await reserve(commit) === 0;
  } catch {
    return false;
  }
}

async function reserveFromPreview(commit: string) {
  // Prisma's preview branch has already validated the database targets.
  const { prisma } = await import('@/lib/prisma');
  const key = 'preview-nutrition:usda:' + commit;
  const rows = await prisma.$queryRaw<{ retryAfterMs: number | null }[]>`
    WITH allowance AS (
      SELECT NOT EXISTS (
        SELECT 1 FROM "RateLimitCounter"
        WHERE "key" = ${key} AND "count" >= ${deploymentLimit}::integer
      ) AS available
    ), slot AS (
      INSERT INTO "RateLimitCounter" ("key", "windowStart", "count")
      SELECT ${sharedKey}, clock_timestamp(), 1 FROM allowance WHERE available
      ON CONFLICT ("key") DO UPDATE SET "windowStart" = clock_timestamp()
      WHERE "RateLimitCounter"."windowStart"
        <= clock_timestamp() - make_interval(secs => ${intervalMs / 1000}::double precision)
      RETURNING "count"
    ), reservation AS (
      INSERT INTO "RateLimitCounter" ("key", "windowStart", "count")
      SELECT ${key}, clock_timestamp(), 1 FROM slot
      ON CONFLICT ("key") DO UPDATE SET "count" = "RateLimitCounter"."count" + 1
      WHERE "RateLimitCounter"."count" < ${deploymentLimit}::integer
      RETURNING "count"
    )
    SELECT CASE
      WHEN EXISTS (SELECT 1 FROM reservation) THEN 0
      WHEN NOT (SELECT available FROM allowance) THEN NULL
      ELSE (
        SELECT GREATEST(1, CEIL(1000 * EXTRACT(EPOCH FROM (
          "windowStart" + make_interval(secs => ${intervalMs / 1000}::double precision) - clock_timestamp()
        )))::integer)
        FROM "RateLimitCounter" WHERE "key" = ${sharedKey}
      )
    END AS "retryAfterMs"
  `;
  return rows[0]?.retryAfterMs ?? null;
}
