import { writeFileSync } from 'node:fs';
import { expect, it } from 'vitest';
import { getTrustedCatalogEstimate } from '@/lib/ai/trusted';
import { buildFoodSearchResponse } from '@/lib/food-search';
import { resolveMenuNutrition } from '@/lib/menu-scan/nutrition';
import { findCatalogFoodMatch } from '@/lib/nutrition/catalog';
import { normalizeFoodQuery } from '@/lib/nutrition/normalizeFoodQuery';
import { localVerifiedCatalogProvider } from '@/lib/nutrition/providers/localVerifiedCatalog';
import { genericQueries } from './fixtures/chain-catalog/generic-queries';

it('measures the catalog paths with external providers stubbed out', async () => {
  const report = [];
  for (const query of genericQueries) {
    const search = await buildFoodSearchResponse({ query, customFoods: [], favoriteMeals: [], recentMeals: [] }, {
      providers: [localVerifiedCatalogProvider],
      ai: { resolveQuery: () => null, rankCandidates: () => null },
    });
    const top = search.results[0];
    const match = findCatalogFoodMatch(query);
    const trusted = getTrustedCatalogEstimate(query, 'snack');
    const provider = await localVerifiedCatalogProvider.lookup({
      text: query, mealType: 'snack', normalizedQuery: normalizeFoodQuery(query),
    });
    const menu = resolveMenuNutrition({
      restaurant: null, dishes: [{ name: query, description: null, section: null, estimate: null, confidence: 'high' }],
    });
    expect(menu.dishes).toEqual([]);
    report.push([
      query, top?.brand ? `${top.name} (${top.sourceLabel})` : '—',
      match?.food.brand ? match.food.canonicalName : '—',
      [...(trusted?.items ?? []), ...(provider?.items ?? [])]
        .filter((item) => item.source_type === 'OFFICIAL_RESTAURANT' || item.match_type === 'exact_branded')
        .map((item) => item.food_name).filter((name, index, items) => items.indexOf(name) === index).join(', ') || '—',
    ]);
  }
  if (process.env.CATALOG_SCOPE_REPORT) {
    const heading = '| Query | Food Search top branded result | Shared matcher top branded row | Chat catalog/provider branded items |';
    const table = [heading, '|---|---|---|---|', ...report.map((row) => `| ${row.join(' | ')} |`)].join('\n');
    writeFileSync(process.env.CATALOG_SCOPE_REPORT, table + '\n');
  }
});

it('uses explicit restaurant context for a menu photo', () => {
  const result = resolveMenuNutrition({
    restaurant: 'Chipotle', dishes: [{ name: 'white rice', description: null, section: null, estimate: null, confidence: 'high' }],
  });
  expect(result.dishes[0]?.reviewItem.food_name).toMatch(/chipotle white rice/i);
});