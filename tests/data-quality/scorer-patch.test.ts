// @vitest-environment node
import { execFileSync } from 'node:child_process';
import { copyFileSync, mkdirSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { resolve } from 'node:path';
import { expect, it } from 'vitest';
import { isChainScopedMatch } from '@/lib/nutrition/catalogScope';

it('applies the scorer patch and uses the original query before aliases are scored', () => {
  mkdirSync('tmp', { recursive: true });
  const dir = mkdtempSync(resolve('tmp/catalog-scope-patch-'));
  try {
    execFileSync('git', ['init', '-q', dir]);
    mkdirSync(resolve(dir, 'lib'));
    const file = resolve(dir, 'lib/food-search.ts');
    copyFileSync('tests/fixtures/chain-catalog/food-search-96-fixture.ts.txt', file);
    execFileSync('git', ['-C', dir, 'apply', resolve('docs/catalog-audit/food-search-scope.patch')]);
    const patched = readFileSync(file, 'utf8');
    expect(patched).toContain("import { isChainScopedMatch } from '@/lib/nutrition/catalogScope';");
    const line = patched.match(/\.filter\(\(food\) => ([^\n]+)\);/);
    expect(line?.[1]).toBeTruthy();
    const predicate = new Function('food', 'normalizedQuery', 'isChainScopedMatch', `return ${line![1]};`);
    const fries = { canonicalName: 'In-N-Out French Fries', brand: 'In-N-Out', active: true };
    const rowPasses = (food: typeof fries, rawText: string, searchText: string) =>
      predicate(food, { rawText, searchText }, isChainScopedMatch);
    expect(rowPasses(fries, 'French fries', 'In-N-Out French Fries')).toBe(false);
    expect(rowPasses(fries, 'innout fries', 'French fries')).toBe(true);
    expect(rowPasses({ ...fries, active: false }, 'innout fries', 'French fries')).toBe(false);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});