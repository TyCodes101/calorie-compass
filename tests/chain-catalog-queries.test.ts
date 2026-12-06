import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { buildFoodSearchResponse, verifiedCatalogFoodsForLookup } from '@/lib/food-search';
import { isChainScopedMatch } from '@/lib/nutrition/catalogScope';
import queries from './fixtures/chain-catalog/queries.json';

type SearchCatalogFood = ReturnType<typeof verifiedCatalogFoodsForLookup>[number];

describe.each(Object.entries(queries))('%s scoped candidate queries', (sourceId, cases) => {
  const { candidates, provenance } = JSON.parse(
    readFileSync(`data/restaurant-catalog/candidates/${sourceId}.json`, 'utf8'),
  ) as { candidates: SearchCatalogFood[]; provenance: Record<string, { printedLine: string }> };

  async function search(query: string) {
    const catalogFoods = candidates.filter((food) => isChainScopedMatch(query, food));
    return buildFoodSearchResponse({ query, catalogFoods, customFoods: [], favoriteMeals: [], recentMeals: [] }, {
      providers: [], ai: { resolveQuery: () => null, rankCandidates: () => null },
    });
  }

  it.each(cases.hits)('finds the sourced candidate for $query', async ({ query, item }) => {
    const result = await search(query);
    expect(result.results[0]?.items[0]?.catalog_food_id).toBe(item);
    expect(provenance[item]?.printedLine).toBeTruthy();
  });

  it('withholds a specific preparation when the search names only the signature', async () => {
    const standard = candidates.find(({ id }) => id === 'in_n_out_double_double_w_onion')!;
    expect(isChainScopedMatch('double-double', standard)).toBe(true);
    expect((await search('double-double')).results).toEqual([]);
  });

  it.each(cases.misses)('keeps the generic query %s out of the chain catalog', async (query) => {
    expect((await search(query)).results).toEqual([]);
  });
});