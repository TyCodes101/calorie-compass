import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

import { buildCandidates, checkRow, diffRows, parseNutritionTable, robotsAllows, sourceMayBeFetched } from '@/scripts/restaurant-ingest/core.mjs';

const UA = 'MacroMeshNutritionBot/1.0 (+https://calorie-compass-chi.vercel.app/support)';

describe('robots.txt', () => {
  it('allows when there are no rules', () => {
    expect(robotsAllows('', UA, '/docs/menu.pdf')).toBe(true);
  });

  it('honors disallow for every agent', () => {
    expect(robotsAllows('User-agent: *\nDisallow: /docs/', UA, '/docs/menu.pdf')).toBe(false);
    expect(robotsAllows('User-agent: *\nDisallow: /admin', UA, '/docs/menu.pdf')).toBe(true);
  });

  it('lets the longest rule win and allow win ties', () => {
    const robots = 'User-agent: *\nDisallow: /docs/\nAllow: /docs/default-source/downloads/';
    expect(robotsAllows(robots, UA, '/docs/default-source/downloads/nutrition_info.pdf')).toBe(true);
    expect(robotsAllows(robots, UA, '/docs/private.pdf')).toBe(false);
  });

  it('uses a group that names our bot over the * group', () => {
    const robots = 'User-agent: *\nAllow: /\n\nUser-agent: MacroMeshNutritionBot\nDisallow: /';
    expect(robotsAllows(robots, UA, '/nutrition.pdf')).toBe(false);
  });

  it('supports * and $ patterns', () => {
    expect(robotsAllows('User-agent: *\nDisallow: /*.pdf$', UA, '/a/b.pdf')).toBe(false);
    expect(robotsAllows('User-agent: *\nDisallow: /*.pdf$', UA, '/a/b.pdf?x=1')).toBe(true);
  });
});

describe('source allowlist', () => {
  const base = { url: 'https://www.example.com/n.pdf', domain: 'www.example.com', termsReviewed: true, automatedAccessAllowed: true };
  it('needs reviewed terms that allow automated access, https, and the allowlisted host', () => {
    expect(sourceMayBeFetched(base).ok).toBe(true);
    expect(sourceMayBeFetched({ ...base, termsReviewed: false }).ok).toBe(false);
    expect(sourceMayBeFetched({ ...base, automatedAccessAllowed: false }).reason).toBe('terms forbid automated access');
    expect(sourceMayBeFetched({ ...base, url: 'http://www.example.com/n.pdf' }).ok).toBe(false);
    expect(sourceMayBeFetched({ ...base, url: 'https://cdn.other.com/n.pdf' }).ok).toBe(false);
  });

  it('only fetches sources whose terms allow it in the shipped allowlist', () => {
    const config = JSON.parse(readFileSync('data/restaurant-ingest/sources.json', 'utf8'));
    const fiveGuys = config.sources.find((source: { id: string }) => source.id === 'fiveguys_official');
    expect(sourceMayBeFetched(fiveGuys).ok).toBe(false);
    for (const source of config.sources) {
      expect(source.termsUrl).toMatch(/^https:\/\//);
      expect(new URL(source.url).hostname).toBe(source.domain);
    }
  });
});

describe('table parsing', () => {
  const columns = ['servingGrams', 'calories', 'protein', 'carbs', 'fat'];

  it('reads an item followed by exactly the configured numbers', () => {
    const { rows, skipped } = parseNutritionTable([
      'ITEM                 SERVING  CAL  PRO  CARB  FAT',
      'Hamburger             243     360   16    37    16',
      'Cheeseburger w/ Onion 268 430 20 39 21',
      'Footnote: values are approximate',
    ].join('\n'), columns);
    expect(rows.map((row: { name: string }) => row.name)).toEqual(['Hamburger', 'Cheeseburger w/ Onion']);
    expect(rows[0].values).toEqual({ servingGrams: 243, calories: 360, protein: 16, carbs: 37, fat: 16 });
    expect(skipped).toEqual([]);
  });

  it('skips rows with a missing or extra value instead of guessing', () => {
    const { rows, skipped } = parseNutritionTable('Fries   125   370   6   54\nShake  425  590  9  91  29  12', columns);
    expect(rows).toEqual([]);
    expect(skipped.map((row: { reason: string }) => row.reason)).toEqual(['expected 5 numbers, found 4', 'expected 5 numbers, found 6']);
  });

  it('can ignore a column by leaving it null', () => {
    const { rows } = parseNutritionTable('Fries  125  370  130  6  54  18', ['servingGrams', 'calories', null, 'protein', 'carbs', 'fat']);
    expect(rows[0].values).toEqual({ servingGrams: 125, calories: 370, protein: 6, carbs: 54, fat: 18 });
  });
});

describe('label check', () => {
  it('passes rows whose calories match 4/4/9', () => {
    expect(checkRow({ calories: 360, protein: 16, carbs: 37, fat: 16 }).ok).toBe(true);
  });

  it('rejects a row whose calories disagree with its macros (a misread column)', () => {
    expect(checkRow({ calories: 360, protein: 16, carbs: 370, fat: 16 }).ok).toBe(false);
    expect(checkRow({ calories: 36, protein: 16, carbs: 37, fat: 16 }).ok).toBe(false);
  });

  it('rejects negatives and absurd values', () => {
    expect(checkRow({ calories: 5000, protein: 100, carbs: 600, fat: 200 }).ok).toBe(false);
    expect(checkRow({ calories: 100, protein: -1, carbs: 20, fat: 2 }).ok).toBe(false);
  });
});

describe('candidates and diff', () => {
  const source = { id: 'testchain_official', chain: 'Test Chain', aliases: ['test chain'], url: 'https://www.example.com/n.pdf' };
  const parsed = parseNutritionTable('Hamburger  243  360  16  37  16\nBad Row  100  999  1  1  1', ['servingGrams', 'calories', 'protein', 'carbs', 'fat']);
  const { accepted, rejected } = buildCandidates(source, parsed, { retrievedAt: '2026-12-05', sha256: 'abc' });

  it('cites the document, its hash, the date and the printed line on every row', () => {
    expect(accepted).toHaveLength(1);
    expect(accepted[0]).toMatchObject({
      id: 'testchain_hamburger',
      canonicalName: 'Test Chain Hamburger',
      sourceUrl: 'https://www.example.com/n.pdf',
      retrievedAt: '2026-12-05',
      documentSha256: 'abc',
      sourceLine: 'Hamburger  243  360  16  37  16',
    });
    expect(rejected[0].name).toBe('Bad Row');
  });

  it('only gives chain-prefixed aliases, so a chain row never answers a generic query', () => {
    expect(accepted[0].aliases).toEqual(['test chain hamburger']);
  });

  it('reports added, changed and removed rows for review', () => {
    const diff = diffRows([{ ...accepted[0], calories: 350 }, { id: 'testchain_gone', canonicalName: 'Gone' }], accepted);
    expect(diff.added).toHaveLength(0);
    expect(diff.changed).toEqual([{ id: 'testchain_hamburger', name: 'Test Chain Hamburger', fields: [{ field: 'calories', from: 350, to: 360 }] }]);
    expect(diff.removed.map((row: { id: string }) => row.id)).toEqual(['testchain_gone']);
  });
});

describe('variant rows', () => {
  it('names a variant after the base item above it', () => {
    const { rows } = parseNutritionTable([
      'Hamburger w/Onion    209   360   16   38   16',
      'with mustard & ketchup instead of spread   202   300   16   38   10',
      'Protein Style® (Bun replaced with Lettuce)   211   210   12   9   14',
    ].join('\n'), ['servingGrams', 'calories', 'protein', 'carbs', 'fat'], { variantRows: '^(?:with |Protein Style)' });
    expect(rows.map((row: { name: string }) => row.name)).toEqual([
      'Hamburger w/Onion',
      'Hamburger w/Onion with mustard & ketchup instead of spread',
      'Hamburger w/Onion Protein Style (Bun replaced with Lettuce)',
    ]);
  });
});
