/** Dependency-free so any server module can ask without pulling in node:fs. See replay-fetch.ts. */
export type ReplayMode = 'replay' | 'record';

export function replayModeFromEnv(env: Record<string, string | undefined> = process.env): ReplayMode | null {
  const raw = env.MACROMESH_REPLAY?.trim().toLowerCase();
  if (!raw || raw === '0' || raw === 'off' || raw === 'false') return null;
  // Never in production: Vercel sets VERCEL=1 at build and run time, and VERCEL_ENV on every deployment.
  if (env.VERCEL || env.VERCEL_ENV) return null;
  return raw === 'record' ? 'record' : 'replay';
}

export function isReplayActive(env: Record<string, string | undefined> = process.env) {
  return replayModeFromEnv(env) !== null;
}
