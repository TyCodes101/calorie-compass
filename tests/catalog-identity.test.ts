import { beforeEach, describe, expect, it } from 'vitest';

import { resolveFoodIntelligenceItem } from '@/lib/food-intelligence/engine';
import { resetFoodSearchCaches } from '@/lib/food-search';

/**
 * The verified local catalog is searched first and its records carry the strongest labels, so a
 * loose alias or fuzzy token there logs the wrong food as Verified. These were all live before the
 * identity check covered catalog records (December 2026).
 */
const noAi = { resolveQuery: () => null, rankCandidates: () => null };

async function topItem(query: string) {
  const result = await resolveFoodIntelligenceItem({ query, mealType: 'lunch', origin: 'chat' }, {
    search: { providers: [], ai: noAi },
  });
  return result?.items[0] ?? null;
}

describe('catalog records must be the food the user named', () => {
  beforeEach(resetFoodSearchCaches);

  it.each([
    ['raisins', /Cane/],
    ['tea', /steak/i],
    ['milk', /Muscle Milk|almond/i],
    ['2% milk', /Muscle Milk/],
    ['coke', /Zero|Diet/],
    ['bacon', /Sandwich/],
    ['orange', /Chicken/],
    ['potato', /Taco/],
    ['waffle', /Fries/],
    ['turkey', /Sub|6-Inch/],
    ['corn', /salsa/i],
    ['fish and chips', /Lay/],
    ["wendy's frosty", /Baconator/],
    ['almonds', /milk/i],
    ['pancakes', /Mix/],
    ['granola', /Bar/],
    ['cheeseburger', /Five Guys/],
    ['mac and cheese', /Panera/],
    ['pepperoni pizza', /Pizza Hut|Domino/],
    ['spicy chicken sandwich', /Wendy/],
    ['chicken nuggets', /McNuggets/],
  ])('%s is never a confident %s', async (query, wrong) => {
    const item = await topItem(query);
    if (item && wrong.test(item.food_name)) {
      expect(item.confidence_label, `${query} -> ${item.food_name}`).not.toMatch(/^(?:Matched|Verified)$/);
    }
  });

  it('logs cooked oatmeal for "oatmeal", not dry oats', async () => {
    const item = await topItem('1 cup oatmeal');
    expect(item).toMatchObject({ food_name: 'Oatmeal, cooked with water', calories: 166 });
  });

  it('asks for the portion when "chicken breast" only matches a per-ounce record', async () => {
    const item = await topItem('chicken breast');
    expect(item?.unit).toBe('oz');
    expect(item?.confidence_label).toBe('Needs Review');
  });

  it('still logs brand-named and plain catalog foods confidently', async () => {
    for (const [query, name] of [['big mac', "McDonald's Big Mac"], ['diet coke', 'Diet Coke'], ['banana', 'Banana'], ['2 eggs', 'Large egg']]) {
      const item = await topItem(query);
      expect(item?.food_name, query).toBe(name);
      expect(item?.confidence_label, query).toMatch(/^(?:Matched|Verified)$/);
    }
  });
});
