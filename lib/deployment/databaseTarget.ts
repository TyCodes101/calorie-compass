type Environment = Readonly<Record<string, string | undefined>>;

const previewPooled = 'PREVIEW_DB_DATABASE_URL';
const previewDirect = 'PREVIEW_DB_DATABASE_URL_UNPOOLED';
const missingPreview = 'Preview deployments need the preview database. Connect it in Vercel.';

export function normalizedDatabaseHost(value: string | undefined) {
  try {
    const url = new URL(value ?? '');
    if (!['postgres:', 'postgresql:'].includes(url.protocol)
      || [...url.searchParams.keys()].some((key) => /^(?:host|hostaddr|socket|service)$/i.test(key))) return null;
    return url.hostname.toLowerCase().replace(/^([^.]+)-pooler(?=\.)/, '$' + '1').replace(/\.$/, '') || null;
  } catch {
    return null;
  }
}

export function resolveDatabaseTarget(env: Environment) {
  if (env.VERCEL_ENV !== 'preview') {
    return { url: env.DATABASE_URL, source: (env.VERCEL_ENV === 'production' ? 'production' : 'local') as 'production' | 'local' };
  }

  const url = env[previewPooled]?.trim();
  const active = normalizedDatabaseHost(url);
  const production = normalizedDatabaseHost(env.DATABASE_URL);
  if (!active || !production) return { error: missingPreview };
  if (active === production || active === normalizedDatabaseHost(env.DATABASE_URL_UNPOOLED)) {
    return { error: 'Preview database matches the production database. Connect a separate database in Vercel.' };
  }
  return { url: url!, source: 'preview' as const };
}

export function resolvePreviewMigrationEnvironment(env: Environment) {
  const target = resolveDatabaseTarget(env);
  if ('error' in target) return { error: target.error };
  const direct = env[previewDirect]?.trim();
  if (target.source !== 'preview' || !direct
    || normalizedDatabaseHost(direct) !== normalizedDatabaseHost(target.url)) {
    return { error: 'Preview migrations need the direct URL for the same preview database. Connect it in Vercel.' };
  }
  return { env: { ...env, DATABASE_URL: target.url, DATABASE_URL_UNPOOLED: direct } };
}
