import { createHash } from 'node:crypto';
import { normalizedDatabaseHost, resolveDatabaseTarget } from './databaseTarget';

export function databaseIdentity(env: Readonly<Record<string, string | undefined>>) {
  if (env.VERCEL_ENV === 'production') return undefined;
  const target = resolveDatabaseTarget(env);
  if ('error' in target) return undefined;
  const active = normalizedDatabaseHost(target.url);
  const production = normalizedDatabaseHost(env.DATABASE_URL);
  if (!active || !production) return undefined;

  const fingerprint = (value: string) => createHash('sha256').update(value).digest('hex').slice(0, 16);
  return { active: fingerprint(active), productionVar: fingerprint(production), source: target.source };
}
