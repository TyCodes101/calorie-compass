import { afterEach, describe, expect, it, vi } from 'vitest';

import { usdaProvider } from '@/lib/nutrition/providers/usda';
import { resetProviderCaches } from '@/lib/nutrition/providers/providerCache';

// FDC Branded rows give nutrients per 100 g or 100 ml and spell the label unit as a GS1 code.
// GRM and MLT used to be unrecognized, so per-100 numbers were shown as one whole serving:
// a 281 ml bottled Frappuccino showed 73 kcal (per 100 ml) instead of about 205.
function branded(servingSize: number, servingSizeUnit: string, household: string) {
  return {
    fdcId: 497086,
    description: 'FRAPPUCCINO CHILLED COFFEE DRINK',
    brandOwner: 'EXAMPLE BEVERAGES',
    dataType: 'Branded',
    servingSize,
    servingSizeUnit,
    householdServingFullText: household,
    foodNutrients: [
      { nutrientName: 'Energy', nutrientNumber: '208', unitName: 'KCAL', value: 73 },
      { nutrientName: 'Protein', nutrientNumber: '203', unitName: 'G', value: 2.43 },
      { nutrientName: 'Carbohydrate, by difference', nutrientNumber: '205', unitName: 'G', value: 13.1 },
      { nutrientName: 'Total lipid (fat)', nutrientNumber: '204', unitName: 'G', value: 1.09 },
    ],
  };
}

async function lookup(food: ReturnType<typeof branded>) {
  vi.stubEnv('USDA_FDC_API_KEY', 'usda-test-key');
  vi.stubGlobal('fetch', vi.fn(async () => new Response(JSON.stringify({ foods: [food] }), {
    status: 200, headers: { 'content-type': 'application/json' },
  })) as unknown as typeof fetch);
  const text = 'example beverages frappuccino chilled coffee drink';
  return usdaProvider.lookup({
    text,
    mealType: 'snack',
    normalizedQuery: {
      rawText: text, normalizedText: text, searchText: text, matchedQuery: text,
      quantity: 1, quantityUnit: null, unitHint: null, brandHint: 'Example Beverages', requestedModifiers: [],
    },
  });
}

afterEach(() => {
  resetProviderCaches();
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});

describe('USDA Branded label units', () => {
  it.each([
    ['MLT', 281, '1 bottle'],
    ['ml', 281, '1 bottle'],
  ])('scales a %s serving from per-100 ml to the whole serving', async (unit, size, household) => {
    const result = await lookup(branded(size, unit, household));
    expect(result?.items[0]?.calories).toBeCloseTo(73 * 2.81, 0);
    expect(result?.items[0]?.unit).toBe('bottle');
  });

  it('scales a GRM serving the same as a g serving', async () => {
    const grm = await lookup(branded(28, 'GRM', '1 bag'));
    resetProviderCaches();
    const g = await lookup(branded(28, 'g', '1 bag'));
    expect(grm?.items[0]?.calories).toBeCloseTo(73 * 0.28, 0);
    expect(grm?.items[0]?.calories).toBe(g?.items[0]?.calories);
  });
});

describe('USDA serving label placeholders', () => {
  it('shows a millilitre serving instead of a "None" household serving', async () => {
    const result = await lookup(branded(411, 'MLT', 'None'));
    expect(result?.items[0]?.unit).toBe('ml');
    expect(result?.items[0]?.quantity).toBe(411);
    expect(result?.items[0]?.calories).toBeCloseTo(73 * 4.11, 0);
  });

  it('shows grams for a GRM serving with an "N/A" household serving', async () => {
    const result = await lookup(branded(28, 'GRM', 'N/A'));
    expect(result?.items[0]?.unit).toBe('g');
  });
});
