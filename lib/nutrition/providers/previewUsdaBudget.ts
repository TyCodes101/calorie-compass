const intervalMs = 12_200;
const deploymentLimit = 390;
const sharedKey = 'preview-nutrition:usda-pacing';

export async function allowPreviewUsdaRequest(
  env: Readonly<Record<string, string | undefined>> = process.env,
  reserve: (commit: string) => Promise<boolean> = reserveFromPreview,
  wait: (ms: number) => Promise<unknown> = (ms) => new Promise((resolve) => setTimeout(resolve, ms)),
) {
  if (env.VERCEL_ENV !== 'preview') return true;
  const commit = env.VERCEL_GIT_COMMIT_SHA;
  if (!commit || !/^[a-f0-9]{40}$/.test(commit)) return false;
  try {
    if (await reserve(commit)) return true;
    await wait(intervalMs);
    return await reserve(commit);
  } catch {
    return false;
  }
}

async function reserveFromPreview(commit: string) {
  // Prisma's preview branch has already validated both database targets.
  const { prisma } = await import('@/lib/prisma');
  const key = 'preview-nutrition:usda:' + commit;
  const rows = await prisma.$queryRaw<{ count: number }[]>`
    WITH slot AS (
      INSERT INTO "RateLimitCounter" ("key", "windowStart", "count")
      VALUES (${sharedKey}, clock_timestamp(), 1)
      ON CONFLICT ("key") DO UPDATE SET "windowStart" = clock_timestamp()
      WHERE "RateLimitCounter"."windowStart"
        <= clock_timestamp() - make_interval(secs => ${intervalMs / 1000}::double precision)
      RETURNING "count"
    )
    INSERT INTO "RateLimitCounter" ("key", "windowStart", "count")
    SELECT ${key}, clock_timestamp(), 1 FROM slot
    ON CONFLICT ("key") DO UPDATE SET "count" = "RateLimitCounter"."count" + 1
    WHERE "RateLimitCounter"."count" < ${deploymentLimit}::integer
    RETURNING "count"
  `;
  return rows.length === 1;
}
