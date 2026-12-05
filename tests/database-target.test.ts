import { describe, expect, it } from 'vitest';
import { normalizedDatabaseHost, resolveDatabaseTarget } from '@/lib/deployment/databaseTarget';

const production = 'postgresql://user@primary.example.test/db';
const preview = 'postgresql://user@staging-pooler.example.test/db';

describe('database target', () => {
  it('uses the isolated preview URL', () => {
    expect(resolveDatabaseTarget({ VERCEL_ENV: 'preview', DATABASE_URL: production, PREVIEW_DB_DATABASE_URL: preview }))
      .toEqual({ source: 'preview', url: preview });
  });

  it.each([undefined, '', 'file:other', production, 'postgres://other@PRIMARY-pooler.example.test/other',
    'postgresql://user@staging.example.test/db?host=primary.example.test'])('refuses an unsafe preview URL', (url) => {
    expect(resolveDatabaseTarget({ VERCEL_ENV: 'preview', DATABASE_URL: production, PREVIEW_DB_DATABASE_URL: url }))
      .toEqual({ error: expect.any(String) });
  });

  it('normalizes the endpoint and checks the unpooled production target too', () => {
    expect(normalizedDatabaseHost(preview)).toBe(normalizedDatabaseHost('postgres://user@STAGING.example.test/db'));
    expect(resolveDatabaseTarget({
      VERCEL_ENV: 'preview', DATABASE_URL: production, DATABASE_URL_UNPOOLED: preview, PREVIEW_DB_DATABASE_URL: preview,
    })).toEqual({ error: expect.any(String) });
  });

  it.each(['production', 'development', undefined])('passes through the original URL in %s', (environment) => {
    const original = ' ' + production + ' ';
    expect(resolveDatabaseTarget({ VERCEL_ENV: environment, DATABASE_URL: original, PREVIEW_DB_DATABASE_URL: preview }))
      .toEqual({ url: original, source: environment === 'production' ? 'production' : 'local' });
  });
});
