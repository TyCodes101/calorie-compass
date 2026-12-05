import { afterEach, describe, expect, it, vi } from 'vitest';

import { normalizeFoodQuery } from '@/lib/nutrition/normalizeFoodQuery';
import { usdaProvider } from '@/lib/nutrition/providers/usda';
import { brandLexicon } from '@/lib/nutrition/trust/brandLexicon';

const nutrients = (kcal: number, protein: number, carbs: number, fat: number) => [
  { nutrientName: 'Energy', nutrientNumber: '1008', unitName: 'KCAL', value: kcal },
  { nutrientName: 'Protein', nutrientNumber: '1003', unitName: 'G', value: protein },
  { nutrientName: 'Carbohydrate, by difference', nutrientNumber: '1005', unitName: 'G', value: carbs },
  { nutrientName: 'Total lipid (fat)', nutrientNumber: '1004', unitName: 'G', value: fat },
];

const general = (fdcId: number, description: string) => ({
  fdcId, description, dataType: 'Survey (FNDDS)', householdServingFullText: '1 bar',
  foodMeasures: [{ disseminationText: '1 bar', gramWeight: 40 }], foodNutrients: nutrients(400, 20, 50, 13),
});
const branded = (fdcId: number, brandOwner: string, description: string, brandName?: string) => ({
  fdcId, description, brandOwner, brandName, dataType: 'Branded', servingSize: 40, servingSizeUnit: 'g',
  householdServingFullText: '1 bar', foodNutrients: nutrients(500, 5, 60, 27),
});

type Body = { query: string; dataType: string[] };

function mockUsda(byType: (dataType: string[]) => unknown[]) {
  const calls: Body[] = [];
  vi.stubGlobal('fetch', vi.fn(async (_url: string, init?: RequestInit) => {
    const body = JSON.parse(String(init?.body ?? '{}')) as Body;
    calls.push(body);
    return Response.json({ foods: byType(body.dataType) });
  }));
  return calls;
}

afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});

describe('one brand system', () => {
  it('gives every lexicon brand a brandHint when its alias is typed', () => {
    const missing = brandLexicon
      .flatMap((entry) => entry.aliases.map((alias) => ({ alias, canonical: entry.canonical })))
      .filter(({ alias }) => !normalizeFoodQuery(alias).brandHint);
    expect(missing).toEqual([]);
  });

  it.each([
    ['heath bar', 'Heath'],
    ['bk whopper', 'Burger King'],
    ['owyn protein shake', 'OWYN'],
    ['ghost energy drink', 'Ghost'],
    ['white claw', 'White Claw'],
  ])('%s -> %s', (query, brand) => {
    expect(normalizeFoodQuery(query).brandHint).toBe(brand);
  });

  it.each(['rice', 'banana', 'greek yogurt', 'jack', 'mike', 'kk', 'canes'])('%s has no brand', (query) => {
    expect(normalizeFoodQuery(query).brandHint).toBeNull();
  });
});

describe('USDA branded retrieval', () => {
  it.each([
    ['heath bar', branded(1, 'The Hershey Company', 'HEATH, MILK CHOCOLATE ENGLISH TOFFEE BAR')],
    ['kind bar', branded(2, 'KIND LLC', 'DARK CHOCOLATE NUTS & SEA SALT BAR', 'KIND')],
    ['owyn protein shake', branded(3, 'OWYN', 'PLANT PROTEIN SHAKE, DARK CHOCOLATE')],
    ['ghost energy drink', branded(4, 'GHOST LLC', 'ENERGY DRINK, SOUR PATCH KIDS', 'GHOST')],
  ])('%s ranks the brand record first', async (query, record) => {
    vi.stubEnv('USDA_FDC_API_KEY', 'usda-test-key');
    const generic = general(10, query.includes('drink') ? 'Energy drink' : query.includes('shake') ? 'Nutritional drink or shake, high protein, NFS' : 'Nutrition bar or meal replacement bar, NFS');
    const calls = mockUsda((types) => (types.includes('Branded') ? [generic, record] : [generic]));
    const results = await usdaProvider.searchCandidates!({ text: query, mealType: 'snack', normalizedQuery: normalizeFoodQuery(query) });
    expect(calls.some((call) => call.dataType.includes('Branded'))).toBe(true);
    expect(results[0]?.items[0]?.sourceId).toBe(String(record.fdcId));
  });

  it('fetches the label for an unknown product name even when a general record scored', async () => {
    vi.stubEnv('USDA_FDC_API_KEY', 'usda-test-key');
    const calls = mockUsda((types) => (types.includes('Branded')
      ? [branded(5, 'Zorbix Foods', 'ZORBIX CRUNCH BAR')]
      : [general(11, 'Nutrition bar or meal replacement bar, NFS')]));
    const results = await usdaProvider.searchCandidates!({ text: 'zorbix bar', mealType: 'snack', normalizedQuery: normalizeFoodQuery('zorbix bar') });
    expect(calls).toHaveLength(2);
    expect(calls[1]?.dataType).toEqual(['Branded']);
    expect(results[0]?.items[0]?.sourceId).toBe('5');
  });

  it.each(['rice', 'banana', 'greek yogurt'])('%s never searches manufacturer labels', async (query) => {
    vi.stubEnv('USDA_FDC_API_KEY', 'usda-test-key');
    const calls = mockUsda(() => [general(12, query === 'rice' ? 'Rice, white, cooked' : query === 'banana' ? 'Banana, raw' : 'Yogurt, Greek, plain')]);
    await usdaProvider.searchCandidates!({ text: query, mealType: 'snack', normalizedQuery: normalizeFoodQuery(query) });
    expect(calls).toHaveLength(1);
    expect(calls[0]?.dataType).not.toContain('Branded');
  });

  it('keeps a general record first when the manufacturer records lack the named word', async () => {
    vi.stubEnv('USDA_FDC_API_KEY', 'usda-test-key');
    mockUsda((types) => (types.includes('Branded')
      ? [branded(6, 'Other Co', 'CHOCOLATE CRUNCH BAR')]
      : [general(13, 'Nutrition bar or meal replacement bar, NFS')]));
    const results = await usdaProvider.searchCandidates!({ text: 'zorbix bar', mealType: 'snack', normalizedQuery: normalizeFoodQuery('zorbix bar') });
    expect(results[0]?.items[0]?.sourceId).not.toBe('6');
  });
});
