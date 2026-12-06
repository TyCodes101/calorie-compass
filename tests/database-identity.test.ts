// @vitest-environment node
import { expect, it } from 'vitest';
import { databaseIdentity } from '../lib/deployment/databaseIdentity';

const env = {
  VERCEL_ENV: 'preview', DATABASE_URL: 'postgresql://user@primary.example.test/data',
  PREVIEW_DB_DATABASE_URL: 'postgresql://user@isolated-pooler.example.test/data',
};

it('reports only stable fingerprints for distinct preview and production endpoints', () => {
  const report = databaseIdentity(env);
  expect(report).toEqual({ source: 'preview', active: expect.stringMatching(/^[0-9a-f]{16}$/), productionVar: expect.stringMatching(/^[0-9a-f]{16}$/) });
  expect(report?.active).not.toBe(report?.productionVar);
  expect(databaseIdentity({ ...env, PREVIEW_DB_DATABASE_URL: 'postgres://other@isolated.example.test/other' })).toEqual(report);
});

it.each([
  { ...env, VERCEL_ENV: 'production' },
  { ...env, PREVIEW_DB_DATABASE_URL: undefined },
  { ...env, DATABASE_URL: undefined },
  { ...env, PREVIEW_DB_DATABASE_URL: env.DATABASE_URL },
])('omits identity when the environment cannot safely report it', (input) => {
  expect(databaseIdentity(input)).toBeUndefined();
});
