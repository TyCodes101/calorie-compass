import { describe, expect, it } from 'vitest';

import { buildFoodSearchResponse } from '@/lib/food-search';
import { normalizeFoodQuery } from '@/lib/nutrition/normalizeFoodQuery';

describe('food search partial word matches', () => {
  it('reads "mike and ikes" as the candy', () => {
    for (const text of ['Mike and ikes', 'mike n ike', 'mike & ikes']) {
      expect(normalizeFoodQuery(text).searchText).toBe('mike and ike candy');
    }
  });

  it('does not offer Jersey Mike\'s for a candy search', async () => {
    const response = await buildFoodSearchResponse(
      { query: 'Mike and ikes', customFoods: [], favoriteMeals: [], recentMeals: [] },
      { providers: [] },
    );
    expect(response.results.map((result) => result.name).join(' ')).not.toMatch(/jersey/i);
  });

  it('does not count one restaurant word twice', async () => {
    const response = await buildFoodSearchResponse(
      { query: 'mike ikes', customFoods: [], favoriteMeals: [], recentMeals: [] },
      { providers: [] },
    );
    expect(response.results.map((result) => result.name).join(' ')).not.toMatch(/jersey/i);
  });
});
