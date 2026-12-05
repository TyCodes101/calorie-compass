// @vitest-environment node
import { expect, it } from 'vitest';
import { reviewLegacy } from '../../scripts/catalog/audit-legacy.mjs';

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