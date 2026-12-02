import { afterEach, describe, expect, it, vi } from 'vitest';

import { normalizeFoodQuery } from '@/lib/nutrition/normalizeFoodQuery';
import { usdaProvider } from '@/lib/nutrition/providers/usda';

type FoodFixture = {
  fdcId: number;
  description: string;
  dataType?: string;
  foodMeasures?: Array<{ disseminationText: string; gramWeight: number }>;
  per100g: { calories: number; protein: number; carbs: number; fat: number };
};

function usdaFood(food: FoodFixture) {
  return {
    fdcId: food.fdcId,
    description: food.description,
    dataType: food.dataType ?? 'Survey (FNDDS)',
    foodMeasures: food.foodMeasures ?? [],
    foodNutrients: [
      { nutrientName: 'Energy', nutrientNumber: '1008', unitName: 'kcal', value: food.per100g.calories },
      { nutrientName: 'Protein', nutrientNumber: '1003', unitName: 'g', value: food.per100g.protein },
      { nutrientName: 'Carbohydrate, by difference', nutrientNumber: '1005', unitName: 'g', value: food.per100g.carbs },
      { nutrientName: 'Total lipid (fat)', nutrientNumber: '1004', unitName: 'g', value: food.per100g.fat },
    ],
  };
}

function stubUsda(foods: FoodFixture[]) {
  vi.stubEnv('USDA_FDC_API_KEY', 'test-usda-key');
  const fetchMock = vi.fn(async () => new Response(JSON.stringify({ foods: foods.map(usdaFood) }), {
    status: 200,
    headers: { 'Content-Type': 'application/json' },
  }));
  vi.stubGlobal('fetch', fetchMock);
  return fetchMock;
}

function searchedQuery(fetchMock: ReturnType<typeof stubUsda>) {
  const init = fetchMock.mock.calls[0]?.[1] as RequestInit | undefined;
  return JSON.parse(String(init?.body ?? '{}')).query as string;
}

afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});

describe('measure words stay out of provider search text', () => {
  it.each([
    ['1 bowl of oatmeal', 'oatmeal', null, 'bowl'],
    ['a bowl of cereal with milk', 'cereal milk', null, 'bowl'],
    ['2 slices of pepperoni pizza', 'pepperoni pizza', 'slice', null],
    ['a cup of white rice', 'white rice', 'cup', null],
    ['half a cup of greek yogurt', 'greek yogurt', 'cup', null],
    ['2 tablespoons of peanut butter', 'peanut butter', 'tbsp', null],
  ])('%s', (text, searchText, quantityUnit, unitHint) => {
    const query = normalizeFoodQuery(text);
    expect(query.searchText).toBe(searchText);
    expect(query.quantityUnit).toBe(quantityUnit);
    expect(query.unitHint).toBe(unitHint);
  });

  it('keeps food nouns that happen to follow a number', () => {
    expect(normalizeFoodQuery('2 eggs').searchText).toBe('egg');
    expect(normalizeFoodQuery('chicken burrito bowl').searchText).toBe('chicken burrito bowl');
    expect(normalizeFoodQuery('1.5 cups cooked quinoa')).toMatchObject({ searchText: 'cooked quinoa', quantity: 1.5, quantityUnit: 'cup' });
  });

  it('searches USDA for oatmeal, not "bowl oatmeal"', async () => {
    const fetchMock = stubUsda([{
      fdcId: 1,
      description: 'Oatmeal, NFS',
      foodMeasures: [{ disseminationText: '1 cup', gramWeight: 240 }],
      per100g: { calories: 76, protein: 2.2, carbs: 11.2, fat: 2.6 },
    }]);
    await usdaProvider.lookup({ text: '1 bowl of oatmeal', mealType: 'breakfast', normalizedQuery: normalizeFoodQuery('1 bowl of oatmeal') });
    expect(searchedQuery(fetchMock)).toBe('oatmeal');
  });
});

describe('USDA natural serving selection', () => {
  const burritoBowl: FoodFixture = {
    fdcId: 2708563,
    description: 'Burrito bowl, chicken, with beans and rice',
    foodMeasures: [
      { disseminationText: '1 cup', gramWeight: 120 },
      { disseminationText: '1 bowl', gramWeight: 400 },
    ],
    per100g: { calories: 145, protein: 13, carbs: 10.6, fat: 5.4 },
  };

  it('defaults a burrito bowl to one bowl instead of one cup', async () => {
    stubUsda([burritoBowl]);
    const response = await usdaProvider.lookup({
      text: 'chicken burrito bowl with rice and beans',
      mealType: 'lunch',
      normalizedQuery: normalizeFoodQuery('chicken burrito bowl with rice and beans'),
    });
    const bowl = response?.items[0];
    expect(bowl).toMatchObject({ quantity: 1, unit: 'bowl', normalizedGrams: 400 });
    expect(bowl?.calories).toBe(580);
  });

  it('fetches full FNDDS portions when search only returns a cup measure for a bowl dish', async () => {
    vi.stubEnv('USDA_FDC_API_KEY', 'test-usda-key');
    const cupOnly = { ...burritoBowl, fdcId: 9001, foodMeasures: [{ disseminationText: '1 cup', gramWeight: 120 }] };
    const fetchMock = vi.fn(async (url: string | URL) => {
      const body = String(url).includes('/food/9001')
        ? { foodPortions: [{ portionDescription: '1 cup', gramWeight: 120 }, { portionDescription: '1 bowl', gramWeight: 400 }] }
        : { foods: [usdaFood(cupOnly)] };
      return new Response(JSON.stringify(body), { status: 200, headers: { 'Content-Type': 'application/json' } });
    });
    vi.stubGlobal('fetch', fetchMock);
    const response = await usdaProvider.lookup({
      text: 'chicken burrito bowl',
      mealType: 'lunch',
      normalizedQuery: normalizeFoodQuery('chicken burrito bowl'),
    });
    expect(response?.items[0]).toMatchObject({ quantity: 1, unit: 'bowl', normalizedGrams: 400 });
    expect(response?.items[0]?.calories).toBe(580);
    expect(fetchMock.mock.calls.some(([url]) => String(url).includes('/food/9001'))).toBe(true);
  });

  it('keeps the search measure when the portion details call fails', async () => {
    vi.stubEnv('USDA_FDC_API_KEY', 'test-usda-key');
    const cupOnly = { ...burritoBowl, fdcId: 9002, foodMeasures: [{ disseminationText: '1 cup', gramWeight: 120 }] };
    vi.stubGlobal('fetch', vi.fn(async (url: string | URL) => (String(url).includes('/food/9002')
      ? new Response('{}', { status: 500 })
      : new Response(JSON.stringify({ foods: [usdaFood(cupOnly)] }), { status: 200, headers: { 'Content-Type': 'application/json' } }))));
    const response = await usdaProvider.lookup({
      text: 'chicken burrito bowl',
      mealType: 'lunch',
      normalizedQuery: normalizeFoodQuery('chicken burrito bowl'),
    });
    expect(response?.items[0]).toMatchObject({ quantity: 1, unit: 'cup' });
  });

  it('does not fetch portion details when the user gave an explicit unit', async () => {
    const fetchMock = stubUsda([{ ...burritoBowl, fdcId: 9003, foodMeasures: [{ disseminationText: '1 cup', gramWeight: 120 }] }]);
    await usdaProvider.lookup({
      text: '2 cups chicken burrito bowl',
      mealType: 'lunch',
      normalizedQuery: normalizeFoodQuery('2 cups chicken burrito bowl'),
    });
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it('still honors an explicit cup request for the same dish', async () => {
    stubUsda([burritoBowl]);
    const response = await usdaProvider.lookup({
      text: '1 cup chicken burrito bowl',
      mealType: 'lunch',
      normalizedQuery: normalizeFoodQuery('1 cup chicken burrito bowl'),
    });
    expect(response?.items[0]).toMatchObject({ quantity: 1, unit: 'cup' });
    expect(response?.items[0]?.calories).toBe(174);
  });

  it('uses the slice measure when the user asks for slices, even if USDA lists the whole pizza first', async () => {
    stubUsda([{
      fdcId: 2,
      description: 'Pizza, pepperoni, regular crust',
      foodMeasures: [
        { disseminationText: '1 pizza (12" dia)', gramWeight: 850 },
        { disseminationText: '1 slice', gramWeight: 107 },
      ],
      per100g: { calories: 280, protein: 12, carbs: 31, fat: 12 },
    }]);
    const response = await usdaProvider.lookup({
      text: '2 slices of pepperoni pizza',
      mealType: 'dinner',
      normalizedQuery: normalizeFoodQuery('2 slices of pepperoni pizza'),
    });
    const pizza = response?.items[0];
    expect(pizza).toMatchObject({ quantity: 2, unit: 'slice' });
    expect(pizza?.calories).toBeGreaterThan(560);
    expect(pizza?.calories).toBeLessThan(650);
  });
});

describe('USDA ranking prefers the plain preparation', () => {
  it('picks plain grilled chicken over the sauced, skin-on variants', async () => {
    stubUsda([
      {
        fdcId: 2705969,
        description: 'Chicken breast, grilled with sauce, skin eaten',
        foodMeasures: [{ disseminationText: '1 cup', gramWeight: 135 }],
        per100g: { calories: 202, protein: 21, carbs: 7.3, fat: 9.2 },
      },
      {
        fdcId: 2705967,
        description: 'Chicken breast, grilled without sauce, skin eaten',
        foodMeasures: [{ disseminationText: '1 cup', gramWeight: 135 }],
        per100g: { calories: 206, protein: 25.7, carbs: 0, fat: 10.6 },
      },
      {
        fdcId: 2705968,
        description: 'Chicken breast, grilled without sauce, skin not eaten',
        foodMeasures: [{ disseminationText: '1 cup', gramWeight: 135 }],
        per100g: { calories: 176, protein: 29.6, carbs: 0, fat: 5.5 },
      },
    ]);
    const response = await usdaProvider.lookup({
      text: 'grilled chicken breast',
      mealType: 'dinner',
      normalizedQuery: normalizeFoodQuery('grilled chicken breast'),
    });
    expect(response?.items[0]?.food_name).toBe('Chicken breast, grilled without sauce, skin not eaten');
  });
});
