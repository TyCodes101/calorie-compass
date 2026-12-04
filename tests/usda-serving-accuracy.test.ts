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
  const fetchMock = vi.fn<typeof fetch>(async () => new Response(JSON.stringify({ foods: foods.map(usdaFood) }), {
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
    ['1 bowl of oatmeal', 'oatmeal', null, null],
    ['a bowl of cereal with milk', 'cereal milk', null, null],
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

  it.each([
    ['glass noodles', 'glass noodles', 1, null],
    ['Cup Noodles', 'cup noodles', 1, null],
    ['2 Cup Noodles', 'cup noodles', 2, null],
    ['1 cup of noodles', 'noodles', 1, 'cup'],
    ['1 cup glass noodles', 'glass noodles', 1, 'cup'],
    ['a bowl of glass noodles', 'glass noodles', 1, null],
    ['1 bowl cooked oatmeal', 'cooked oatmeal', 1, null],
  ])('preserves the food name in %s', (text, searchText, quantity, quantityUnit) => {
    expect(normalizeFoodQuery(text)).toMatchObject({ searchText, quantity, quantityUnit });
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

  it('loads USDA food details when search omits the bowl portion', async () => {
    vi.stubEnv('USDA_FDC_API_KEY', 'test-usda-key');
    const fetchMock = vi.fn()
      .mockResolvedValueOnce(new Response(JSON.stringify({ foods: [usdaFood({
        fdcId: 2708563,
        description: 'Burrito bowl, chicken, with beans and rice',
        foodMeasures: [{ disseminationText: '1 cup', gramWeight: 120 }],
        per100g: { calories: 145, protein: 13, carbs: 10.6, fat: 5.4 },
      })] }), { status: 200, headers: { 'Content-Type': 'application/json' } }))
      .mockResolvedValueOnce(new Response(JSON.stringify({ foodPortions: [{
        amount: 1,
        gramWeight: 400,
        portionDescription: 'bowl',
      }] }), { status: 200, headers: { 'Content-Type': 'application/json' } }));
    vi.stubGlobal('fetch', fetchMock);

    const response = await usdaProvider.lookup({
      text: 'chicken burrito bowl with rice and beans',
      mealType: 'lunch',
      normalizedQuery: normalizeFoodQuery('chicken burrito bowl with rice and beans'),
    });

    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(String(fetchMock.mock.calls[1]?.[0])).toContain('/food/2708563?');
    expect(response?.items[0]).toMatchObject({ quantity: 1, unit: 'bowl', normalizedGrams: 400, calories: 580 });
  });

  it('does not load details when the requested cup portion is already available', async () => {
    const fetchMock = stubUsda([{
      ...burritoBowl,
      foodMeasures: [{ disseminationText: '1 cup', gramWeight: 120 }],
    }]);
    await usdaProvider.lookup({
      text: '1 cup chicken burrito bowl',
      mealType: 'lunch',
      normalizedQuery: normalizeFoodQuery('1 cup chicken burrito bowl'),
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

  it('keeps the sauced variant when the user asked for sauce', async () => {
    stubUsda([
      {
        fdcId: 2705968,
        description: 'Chicken breast, grilled without sauce, skin not eaten',
        foodMeasures: [{ disseminationText: '1 cup', gramWeight: 135 }],
        per100g: { calories: 176, protein: 29.6, carbs: 0, fat: 5.5 },
      },
      {
        fdcId: 2705970,
        description: 'Chicken breast, grilled with sauce, skin not eaten',
        foodMeasures: [{ disseminationText: '1 cup', gramWeight: 135 }],
        per100g: { calories: 178, protein: 24.3, carbs: 7.3, fat: 4.9 },
      },
    ]);
    const response = await usdaProvider.lookup({
      text: 'grilled chicken breast with sauce',
      mealType: 'dinner',
      normalizedQuery: normalizeFoodQuery('grilled chicken breast with sauce'),
    });
    expect(response?.items[0]?.food_name).toBe('Chicken breast, grilled with sauce, skin not eaten');
  });
});

describe('USDA branded serving weight follows the selected measure', () => {
  it('scales one slice by the slice weight, not the label serving weight', async () => {
    vi.stubEnv('USDA_FDC_API_KEY', 'test-usda-key');
    vi.stubGlobal('fetch', vi.fn(async () => new Response(JSON.stringify({ foods: [{
      ...usdaFood({
        fdcId: 77,
        description: 'Pepperoni pizza',
        dataType: 'Branded',
        foodMeasures: [{ disseminationText: '1 slice', gramWeight: 100 }],
        per100g: { calories: 250, protein: 10, carbs: 30, fat: 10 },
      }),
      brandOwner: 'Acme',
      servingSize: 200,
      servingSizeUnit: 'g',
    }] }), { status: 200, headers: { 'Content-Type': 'application/json' } })));
    const response = await usdaProvider.lookup({
      text: 'acme pepperoni pizza 1 slice',
      mealType: 'dinner',
      normalizedQuery: { ...normalizeFoodQuery('1 slice acme pepperoni pizza'), brandHint: 'Acme' },
    });
    expect(response?.items[0]).toMatchObject({ quantity: 1, unit: 'slice' });
    expect(response?.items[0]?.calories).toBe(250);
  });
});

describe('USDA ranking prefers the plain food over mixed dishes', () => {
  it('picks cooked white rice over beans and white rice', async () => {
    stubUsda([
      {
        fdcId: 2708990,
        description: 'Beans and white rice',
        foodMeasures: [{ disseminationText: '1 cup', gramWeight: 170 }],
        per100g: { calories: 164, protein: 6.5, carbs: 25.2, fat: 4.2 },
      },
      {
        fdcId: 2708994,
        description: 'Black beans and white rice',
        foodMeasures: [{ disseminationText: '1 cup', gramWeight: 170 }],
        per100g: { calories: 160, protein: 6, carbs: 24.4, fat: 4.3 },
      },
      {
        fdcId: 2708418,
        description: 'Rice, white, cooked, no added fat',
        foodMeasures: [{ disseminationText: '1 cup', gramWeight: 158 }],
        per100g: { calories: 130, protein: 2.7, carbs: 28.2, fat: 0.3 },
      },
    ]);
    const response = await usdaProvider.lookup({
      text: 'a cup of white rice',
      mealType: 'dinner',
      normalizedQuery: normalizeFoodQuery('a cup of white rice'),
    });
    expect(response?.items[0]?.food_name).toBe('Rice, white, cooked, no added fat');
    expect(response?.items[0]?.calories).toBeCloseTo(205.4, 0);
  });

  it('still matches a mixed dish when the user asked for it', async () => {
    stubUsda([
      {
        fdcId: 2708418,
        description: 'Rice, white, cooked, no added fat',
        foodMeasures: [{ disseminationText: '1 cup', gramWeight: 158 }],
        per100g: { calories: 130, protein: 2.7, carbs: 28.2, fat: 0.3 },
      },
      {
        fdcId: 2708994,
        description: 'Black beans and white rice',
        foodMeasures: [{ disseminationText: '1 cup', gramWeight: 170 }],
        per100g: { calories: 160, protein: 6, carbs: 24.4, fat: 4.3 },
      },
    ]);
    const response = await usdaProvider.lookup({
      text: 'black beans and white rice',
      mealType: 'dinner',
      normalizedQuery: normalizeFoodQuery('black beans and white rice'),
    });
    expect(response?.items[0]?.food_name).toBe('Black beans and white rice');
  });
});

