import { readFileSync } from 'node:fs';
import path from 'node:path';

import { describe, expect, it } from 'vitest';

import { getPrismaMigrationPlan } from '../scripts/prisma-migrate-deploy-if-configured.mjs';

describe('Prisma migration deploy build guard', () => {
  it('prevents a Vercel preview build from migrating a configured shared database', () => {
    const plan = getPrismaMigrationPlan({ VERCEL_ENV: 'preview', DATABASE_URL: 'postgresql://example.invalid/macromesh' });
    expect(plan).toMatchObject({ shouldRun: false, failed: true });
  });
  const pooled = 'postgresql://user@preview-pooler.example.invalid/db';
  const direct = 'postgresql://user@preview.example.invalid/db';
  const shared = 'postgresql://user@prod.example.invalid/db';
  const preview = {
    VERCEL_ENV: 'preview', DATABASE_URL: shared, DATABASE_URL_UNPOOLED: shared,
    PREVIEW_DB_DATABASE_URL: pooled, PREVIEW_DB_DATABASE_URL_UNPOOLED: direct,
  };

  it('overrides both Prisma variables in the preview child environment only', () => {
    const plan = getPrismaMigrationPlan(preview);
    expect(plan).toMatchObject({ shouldRun: true, childEnv: { DATABASE_URL: pooled, DATABASE_URL_UNPOOLED: direct } });
    expect(preview.DATABASE_URL).toBe(shared);
    expect(preview.DATABASE_URL_UNPOOLED).toBe(shared);
    expect(getPrismaMigrationPlan({ ...preview, VERCEL_ENV: 'production' })).not.toHaveProperty('childEnv');
  });

  it.each([undefined, shared])('fails when the isolated direct URL is missing or points elsewhere', (directUrl) => {
    expect(getPrismaMigrationPlan({ ...preview, PREVIEW_DB_DATABASE_URL_UNPOOLED: directUrl }))
      .toMatchObject({ shouldRun: false, failed: true });
  });

  it('allows skipping migrations only after preview isolation validates', () => {
    expect(getPrismaMigrationPlan({ ...preview, SKIP_PRISMA_MIGRATE_DEPLOY: 'true' })).toMatchObject({ shouldRun: false });
    expect(getPrismaMigrationPlan({ VERCEL_ENV: 'preview', SKIP_PRISMA_MIGRATE_DEPLOY: 'true' }))
      .toMatchObject({ shouldRun: false, failed: true });
  });

  it('skips safely when DATABASE_URL is not configured', () => {
    const plan = getPrismaMigrationPlan({}, process.cwd());

    expect(plan.shouldRun).toBe(false);
    expect(plan.reason).toMatch(/DATABASE_URL/i);
  });

  it('skips migrations when a build has a database but no verified environment', () => {
    const plan = getPrismaMigrationPlan({ DATABASE_URL: 'postgresql://example.invalid/macromesh' });
    expect(plan.shouldRun).toBe(false);
  });

  it('honors the explicit skip override', () => {
    const plan = getPrismaMigrationPlan(
      {
        DATABASE_URL: 'postgresql://example.invalid/macromesh',
        SKIP_PRISMA_MIGRATE_DEPLOY: '1',
      },
      process.cwd()
    );

    expect(plan.shouldRun).toBe(false);
    expect(plan.reason).toMatch(/skip/i);
  });

  it('plans to deploy migrations when a production database URL is present', () => {
    const plan = getPrismaMigrationPlan(
      {
        DATABASE_URL: 'postgresql://example.invalid/macromesh',
        VERCEL_ENV: 'production',
      },
      process.cwd()
    );

    expect(plan.shouldRun).toBe(true);
    expect(plan.command).toContain('prisma');
    expect(plan.args).toEqual(['migrate', 'deploy']);
  });

  it('wires the migration guard into npm build so TestFlight deploys have the current schema', () => {
    const packageJson = JSON.parse(readFileSync(path.join(process.cwd(), 'package.json'), 'utf8')) as {
      scripts?: Record<string, string>;
    };

    expect(packageJson.scripts?.build).toMatch(/prisma-migrate-deploy-if-configured/);
    expect(packageJson.scripts?.build).toMatch(/next build/);
  });
});
