import { afterEach, describe, expect, it, vi } from 'vitest';

import { usdaProvider } from '@/lib/nutrition/providers/usda';
import { normalizeFoodQuery } from '@/lib/nutrition/normalizeFoodQuery';
import { resetProviderCaches } from '@/lib/nutrition/providers/providerCache';

const brandedFood = {
  fdcId: 123,
  gtinUpc: '012345678905',
  description: 'CREAMY CRISP PROTEIN BAR',
  brandOwner: 'EXAMPLE FOODS',
  dataType: 'Branded',
  servingSize: 55,
  servingSizeUnit: 'g',
  householdServingFullText: '1 bar (55 g)',
  foodNutrients: [
    { nutrientName: 'Energy', nutrientNumber: '1008', unitName: 'KCAL', value: 360 },
    { nutrientName: 'Protein', nutrientNumber: '1003', unitName: 'G', value: 36 },
    { nutrientName: 'Carbohydrate, by difference', nutrientNumber: '1005', unitName: 'G', value: 32 },
    { nutrientName: 'Total lipid (fat)', nutrientNumber: '1004', unitName: 'G', value: 12 },
    { nutrientName: 'Sodium, Na', nutrientNumber: '1093', unitName: 'MG', value: 400 },
  ],
};

const burritoBowlFood = {
  fdcId: 456,
  description: 'Burrito bowl, chicken, with beans and rice',
  dataType: 'Survey (FNDDS)',
  householdServingFullText: '1 cup',
  foodMeasures: [
    { disseminationText: '1 cup', gramWeight: 120 },
  ],
  foodNutrients: [
    { nutrientName: 'Energy', nutrientNumber: '1008', unitName: 'KCAL', value: 145 },
    { nutrientName: 'Protein', nutrientNumber: '1003', unitName: 'G', value: 8 },
    { nutrientName: 'Carbohydrate, by difference', nutrientNumber: '1005', unitName: 'G', value: 18 },
    { nutrientName: 'Total lipid (fat)', nutrientNumber: '1004', unitName: 'G', value: 4 },
  ],
};

afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});

describe('USDA serving normalization', () => {
  it.each([
    ['1 Shake', 48, { calories: 158.4, quantity: 1, unit: 'shake' }],
    ['unparsed package text', 48, { calories: 48, quantity: 100, unit: 'ml' }],
    ['1 Shake', 20, null],
  ])('keeps the liquid nutrient basis tied to the serving %s (%s kcal)', async (household, calories, expected) => {
    resetProviderCaches();
    vi.stubEnv('USDA_FDC_API_KEY', 'usda-test-key');
    vi.stubGlobal('fetch', vi.fn(async () => Response.json({ foods: [{
      ...brandedFood, brandOwner: 'Premier Nutrition', description: 'CAFE LATTE HIGH PROTEIN SHAKE',
      servingSize: 330, servingSizeUnit: 'mL', householdServingFullText: household,
      foodNutrients: [{ nutrientName: 'Energy', nutrientNumber: '1008', unitName: 'KCAL', value: calories }],
    }] })));
    const text = 'premier protein cafe latte';
    const result = await usdaProvider.lookup({ text, mealType: 'snack', normalizedQuery: normalizeFoodQuery(text) });
    if (expected === null) expect(result).toBeNull();
    else expect(result?.items[0]).toMatchObject(expected);
  });

  it('keeps the Reese’s Pieces product name together in USDA display text', async () => {
    resetProviderCaches();
    vi.stubEnv('USDA_FDC_API_KEY', 'usda-test-key');
    vi.stubGlobal('fetch', vi.fn(async () => Response.json({ foods: [{
      ...brandedFood, brandOwner: 'The Hershey Company', description: "REESE'S, PIECES, PEANUT CANDY",
    }] })));
    const text = "reese's pieces";
    const results = await usdaProvider.searchCandidates!({ text, mealType: 'snack', normalizedQuery: normalizeFoodQuery(text) });
    expect(results[0]?.items[0]?.food_name).toBe("The Hershey Company REESE'S PIECES, PEANUT CANDY");
  });

  it('uses the product brand reported on the USDA row when the label names Premier Protein', async () => {
    resetProviderCaches();
    vi.stubEnv('USDA_FDC_API_KEY', 'usda-test-key');
    vi.stubGlobal('fetch', vi.fn(async () => Response.json({ foods: [{
      ...brandedFood, brandOwner: 'Premier Nutrition Corporation', brandName: 'Premier Protein',
      description: 'CAFE LATTE HIGH PROTEIN SHAKE', servingSize: 330, servingSizeUnit: 'mL',
      householdServingFullText: '1 Shake',
      foodNutrients: [{ nutrientName: 'Energy', nutrientNumber: '1008', unitName: 'KCAL', value: 48 }],
    }] })));
    const text = 'premier protein cafe latte';
    const lookup = await usdaProvider.lookup({ text, mealType: 'snack', normalizedQuery: normalizeFoodQuery(text) });
    expect(lookup?.items[0]).toMatchObject({
      source_brand: 'Premier Protein',
      food_name: 'Premier Protein CAFE LATTE HIGH PROTEIN SHAKE',
      calories: 158.4, quantity: 1, unit: 'shake',
    });
  });

  it.each(['Heath bar', 'KIND bar', 'OWYN protein shake', 'Ghost energy drink'])('includes label rows on the first USDA request for %s', async (query) => {
    resetProviderCaches();
    vi.stubEnv('USDA_FDC_API_KEY', 'usda-test-key');
    const hint = normalizeFoodQuery(query);
    const candidate = { ...brandedFood, description: query, brandOwner: hint.brandHint };
    const fetchMock = vi.fn<typeof fetch>(async () => Response.json({ foods: [burritoBowlFood, candidate] }));
    vi.stubGlobal('fetch', fetchMock);
    const results = await usdaProvider.searchCandidates!({ text: query, mealType: 'snack', normalizedQuery: hint });
    const request = fetchMock.mock.calls[0]!;
    const dataTypes = request[1]?.body ? JSON.parse(String(request[1].body)).dataType : new URL(String(request[0])).searchParams.getAll('dataType');
    expect(dataTypes).toContain('Branded');
    expect(results[0]?.items[0]?.source_brand).toBe(hint.brandHint);
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });
  it('uses Foundation Foods energy in kcal and scales it once for a weighed portion', async () => {
    vi.stubEnv('USDA_FDC_API_KEY', 'usda-test-key');
    const food = { fdcId: 777, description: 'Chicken breast, cooked, roasted', dataType: 'Foundation', foodNutrients: [
      { nutrientName: 'Energy', nutrientNumber: '1062', unitName: 'kJ', value: 690 },
      { nutrientName: 'Energy (Atwater General Factors)', nutrientId: 2047, unitName: 'kcal', value: 156 },
      { nutrientName: 'Energy (Atwater Specific Factors)', nutrientId: 2048, unitName: 'kcal', value: 165 },
      { nutrientName: 'Protein', nutrientNumber: '1003', unitName: 'G', value: 31.02 },
    ] };
    vi.stubGlobal('fetch', vi.fn(async () => Response.json({ foods: [food] })));
    const text = '200 g roasted chicken breast';
    const result = await usdaProvider.lookup({ text, mealType: 'dinner', normalizedQuery: normalizeFoodQuery(text) });
    expect(result?.items[0]).toMatchObject({ calories: 330, protein: 62.04, quantity: 200, unit: 'g', sourceId: '777' });
    expect(result?.items[0]?.notes).toContain('FDC 777 (Foundation)');
  });

  it('treats missing energy as missing data even if the name matches', async () => {
    vi.stubEnv('USDA_FDC_API_KEY', 'usda-test-key');
    vi.stubGlobal('fetch', vi.fn(async () => Response.json({ foods: [
      { ...brandedFood, foodNutrients: brandedFood.foodNutrients.filter(({ nutrientNumber }) => nutrientNumber !== '1008') },
    ] })));
    const text = 'Example Foods Creamy Crisp Protein Bar';
    const result = await usdaProvider.lookup({ text, mealType: 'snack', normalizedQuery: normalizeFoodQuery(text) });
    expect(result).toBeNull();
  });
  it('converts branded per-100g nutrients to a natural serving before quantity scaling', async () => {
    vi.stubEnv('USDA_FDC_API_KEY', 'usda-test-key');
    vi.stubGlobal('fetch', vi.fn(async () => new Response(JSON.stringify({ foods: [brandedFood] }), {
      status: 200, headers: { 'content-type': 'application/json' },
    })) as unknown as typeof fetch);

    const result = await usdaProvider.lookup({
      text: '2 Example Foods Creamy Crisp protein bars',
      mealType: 'snack',
      normalizedQuery: {
        rawText: '2 Example Foods Creamy Crisp protein bars',
        normalizedText: '2 Example Foods Creamy Crisp protein bars',
        searchText: 'Example Foods Creamy Crisp protein bar',
        matchedQuery: 'Example Foods Creamy Crisp protein bar',
        quantity: 2,
        quantityUnit: 'bar',
        unitHint: 'bar',
        brandHint: 'Example Foods',
        requestedModifiers: [],
      },
    });

    expect(result?.items[0]).toMatchObject({
      quantity: 2,
      unit: 'bar',
      calories: 396,
      protein: 39.6,
      carbs: 35.2,
      fat: 13.2,
      normalizedGrams: 55,
    });
  });

  it('preserves a leading-zero barcode and returns one natural serving', async () => {
    vi.stubEnv('USDA_FDC_API_KEY', 'usda-test-key');
    const fetchMock = vi.fn<typeof fetch>(async () => new Response(JSON.stringify({ foods: [brandedFood] }), {
      status: 200, headers: { 'content-type': 'application/json' },
    }));
    vi.stubGlobal('fetch', fetchMock as unknown as typeof fetch);

    const result = await usdaProvider.lookupBarcode?.({ barcode: '012345678905', mealType: 'snack' });
    expect(result?.items[0]).toMatchObject({ quantity: 1, unit: 'bar', calories: 198, sourceId: '012345678905' });
    const requestBody = JSON.parse(String((fetchMock.mock.calls[0]?.[1] as RequestInit).body));
    expect(requestBody.query).toBe('012345678905');
  });

  it('requires review when a whole-dish query only has a cup measure', async () => {
    vi.stubEnv('USDA_FDC_API_KEY', 'usda-test-key');
    vi.stubGlobal('fetch', vi.fn(async () => new Response(JSON.stringify({ foods: [burritoBowlFood] }), {
      status: 200, headers: { 'content-type': 'application/json' },
    })) as unknown as typeof fetch);

    const result = await usdaProvider.lookup({
      text: 'Chicken burrito bowl with rice and beans',
      mealType: 'dinner',
      normalizedQuery: {
        rawText: 'Chicken burrito bowl with rice and beans',
        normalizedText: 'chicken burrito bowl with rice and beans',
        searchText: 'chicken burrito bowl rice beans',
        matchedQuery: 'Chicken Burrito Bowl Rice Beans',
        quantity: 1,
        quantityUnit: null,
        unitHint: null,
        brandHint: null,
        requestedModifiers: [],
      },
    });

    expect(result?.items[0]).toMatchObject({
      quantity: 1,
      unit: 'cup',
      calories: 174,
      confidence_label: 'Needs Review',
      review_status: 'required',
    });
    expect(result?.items[0]?.notes).toMatch(/whole bowl.*1 cup/i);
  });

  it('keeps the same USDA cup serving matched when the user explicitly requests one cup', async () => {
    vi.stubEnv('USDA_FDC_API_KEY', 'usda-test-key');
    vi.stubGlobal('fetch', vi.fn(async () => new Response(JSON.stringify({ foods: [burritoBowlFood] }), {
      status: 200, headers: { 'content-type': 'application/json' },
    })) as unknown as typeof fetch);

    const result = await usdaProvider.lookup({
      text: '1 cup chicken burrito bowl with rice and beans',
      mealType: 'dinner',
      normalizedQuery: {
        rawText: '1 cup chicken burrito bowl with rice and beans',
        normalizedText: '1 cup chicken burrito bowl with rice and beans',
        searchText: 'chicken burrito bowl rice beans',
        matchedQuery: 'Chicken Burrito Bowl Rice Beans',
        quantity: 1,
        quantityUnit: 'cup',
        unitHint: null,
        brandHint: null,
        requestedModifiers: [],
      },
    });

    expect(result?.items[0]).toMatchObject({
      quantity: 1,
      unit: 'cup',
      calories: 174,
      confidence_label: 'Matched',
    });
    expect(result?.items[0]?.review_status).not.toBe('required');
  });
});
