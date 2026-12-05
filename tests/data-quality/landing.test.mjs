// @vitest-environment node
import { execFileSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { resolve } from 'node:path';
import { expect, it } from 'vitest';
import { applyLandingPlan, canApplyLanding, verifyLanding } from '../../scripts/catalog/land.mjs';

const read = (path) => JSON.parse(readFileSync(path, 'utf8'));
const fixture = 'tests/fixtures/chain-catalog/catalog-96.json';
const planPath = 'data/restaurant-catalog/landing-plan.json';
const run = (input, out) => execFileSync(process.execPath, [
  'scripts/catalog/land.mjs', `--input=${input}`, `--out=${out}`,
], { env: { ...process.env, NODE_NO_WARNINGS: '1' } });

it('materializes the exact reviewed catalog twice with the same green result', () => {
  mkdirSync('tmp', { recursive: true });
  const dir = mkdtempSync(resolve('tmp/catalog-land-'));
  try {
    const first = resolve(dir, 'first');
    const second = resolve(dir, 'second');
    run(fixture, first);
    const staged = resolve(first, 'nutrition-catalog.json');
    run(staged, second);
    for (const name of ['nutrition-catalog.json', 'provenance.json', 'estimate-only.json']) {
      expect(read(resolve(first, name))).toEqual(read(resolve(second, name)));
    }
    const plan = read(planPath);
    const verified = read(staged).foods.filter(({ id, active }) => active !== false && !plan.estimateOnly.includes(id));
    expect(verified.every(({ id }) => Boolean(plan.provenance[id]))).toBe(true);
    const findings = verifyLanding(read(staged), plan);
    expect(findings.filter(({ severity }) => severity === 'fail')).toEqual([]);
    expect(findings.some(({ code }) => code === 'UNVERIFIED_BADGE')).toBe(false);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

it('requires another review if the exact base catalog changed', () => {
  const catalog = read(fixture);
  catalog.foods[0].calories += 1;
  expect(() => applyLandingPlan(catalog, read(planPath))).toThrow(/changed since the review/);
});
it('permits the correct draft only with PR #96 merged or its current head included', () => {
  const headSha = 'a'.repeat(40);
  const contains = (sha) => sha === headSha;
  const branch = 'codex/catalog-receipts';
  expect(canApplyLanding(branch, { merged: true }, () => false)).toBe(true);
  expect(canApplyLanding(branch, { merged: false, headSha }, contains)).toBe(true);
  expect(canApplyLanding(branch, { merged: false, headSha: 'b'.repeat(40) }, contains)).toBe(false);
  expect(canApplyLanding('main', { merged: true, headSha }, contains)).toBe(false);
});
