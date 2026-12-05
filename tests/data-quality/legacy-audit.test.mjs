// @vitest-environment node
import { expect, it } from 'vitest';
import { historicalTable, reviewLegacy } from '../../scripts/catalog/audit-legacy.mjs';

const values = { calories: 100, protein: 5, carbs: 11, fat: 4, fiber: 1, sugar: 4, sodium: 20 };
const row = { id: 'test', canonicalName: 'Fixture exact bar', brand: 'Fixture', sourceId: 'brand', servingGrams: 60, ...values };
const catalog = { sources: [{ id: 'brand', sourceType: 'GENERIC_REFERENCE' }], foods: [row] };
const official = {
  fdcId: 123, description: 'Exact Bar', brandOwner: 'Fixture', portionMatches: true,
  values: { ...values, sugar: 5 },
  receipt: { sourceUrl: 'https://fdc.nal.usda.gov/food-details/123/nutrients', printedLine: '$.BrandedFoods[1].labelNutrients' },
};
const snapshot = (matches) => ({ completed: { branded_food_json: {} }, matches: { test: matches } });

it('copies publisher numbers only when one product, serving and complete label are confirmed', () => {
  expect(reviewLegacy(catalog, [], [], snapshot([official]))).toMatchObject([
    { outcome: 'CORRECTED', differences: ['sugar'], before: { sugar: 4 }, after: { sugar: 5 } },
  ]);
  expect(reviewLegacy(catalog, [], [], snapshot([{ ...official, values }]))).toMatchObject([{ outcome: 'CONFIRMED' }]);
  expect(reviewLegacy(catalog, [], [], snapshot([{ ...official, portionMatches: false }]))).toMatchObject([{ outcome: 'AMBIGUOUS' }]);
  expect(reviewLegacy(catalog, [], [], snapshot([official, { ...official, fdcId: 456 }]))).toMatchObject([{ outcome: 'AMBIGUOUS' }]);
  expect(reviewLegacy(catalog, [], [], snapshot([]))).toMatchObject([{ outcome: 'NOT_FOUND' }]);
  expect(reviewLegacy(catalog, [], [], null)).toMatchObject([{ outcome: 'NO_ACCESS' }]);
});
it('uses an identified USDA portion and preserves legacy nutrition inside rounding', () => {
  const generic = { ...row, brand: null, servingGrams: undefined, canonicalName: 'Example cooked food', servingQuantity: 1, servingUnit: 'cup' };
  const input = { ...catalog, foods: [generic] };
  const publisherReceipt = { ...official.receipt, portionId: 75, gramWeight: 155, nutrientIds: { calories: 1008, protein: 1003, carbs: 1005, fat: 1004, fiber: 1079, sugar: 2000, sodium: 1093 }, dataType: 'Survey (FNDDS)' };
  const candidate = { ...official, receipt: publisherReceipt, values: { ...values, calories: 105, protein: 5.5 } };
  const derive = (matches) => reviewLegacy(input, [], [], {
    completed: { foundation_food_json: {}, sr_legacy_food_json: {}, survey_food_json: {} }, matches: { test: matches },
  });
  expect(derive([candidate])).toMatchObject([{ outcome: 'CONFIRMED', differences: [], patch: { servingGrams: 155 } }]);
  expect(derive([candidate])[0].patch.calories).toBeUndefined();
  expect(derive([{ ...candidate, values: { ...values, calories: 135 } }])).toMatchObject([
    { outcome: 'CORRECTED', differences: ['calories', 'servingGrams'], patch: { calories: 135 } },
  ]);
  expect(derive([candidate, { ...candidate, fdcId: 456, values: { ...values, calories: 155 } }])).toMatchObject([
    { outcome: 'AMBIGUOUS' },
  ]);
  expect(derive([{ ...candidate, receipt: official.receipt }])).toMatchObject([{ outcome: 'AMBIGUOUS' }]);
});

it('reports historical record IDs only after both public datasets are available', () => {
  const sources = [
    { chain: 'Example Grill', inTop50: true, status: 'NO_ACCESS', termsReviewed: true },
    { chain: 'Other Grill', inTop50: true, status: 'INGESTED', termsReviewed: true },
  ];
  const record = { chain: 'Example Grill', fdcId: 291, description: 'Example Grill House Burger', publicationDate: '2018-04-01' };
  const complete = { completed: { sr_legacy_food_json: {}, survey_food_json: {} }, historicalRestaurantMatches: [record, record] };
  expect(historicalTable(sources, { ...complete, completed: {} })).toBeNull();
  const table = historicalTable(sources, complete);
  expect(table).toContain('2018-04-01');
  expect(table.match(/Example Grill House Burger/g)).toHaveLength(1);
  expect(table).not.toContain('Other Grill');
});
