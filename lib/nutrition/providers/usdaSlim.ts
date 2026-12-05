/**
 * USDA search answers carry ~60 nutrients per food plus long derivation notes. Only energy and the
 * label macros are ever read, so the cache keeps those and drops the rest. That keeps a cached
 * search near 10 KB instead of ~70 KB.
 *
 * FDC search results identify a nutrient by `nutrientId` (1008), a legacy `nutrientNumber` ("208")
 * and a name. Keep an entry when any of the three matches.
 */
const KEPT_NUTRIENT_IDS = new Set([
  '1008', '2047', '2048', '1062', // energy: kcal, Atwater general/specific, kJ
  '1003', '1004', '1005', // protein, fat, carbohydrate
  '1079', '2000', '1063', '1235', // fiber, sugars, added sugars
  '1093', '1258', '1253', '1257', // sodium, saturated fat, cholesterol, trans fat
]);
const KEPT_NUTRIENT_NUMBERS = new Set([
  '208', '957', '958', '268',
  '203', '204', '205',
  '291', '269', '539',
  '307', '606', '601', '605',
  ...KEPT_NUTRIENT_IDS,
]);
const KEPT_NUTRIENT_NAMES = [
  /^energy\b/i,
  /^protein$/i,
  /^total lipid \(fat\)$/i,
  /^carbohydrate, by difference$/i,
  /^fiber, total dietary$/i,
  /^sugars, (?:total|added)/i,
  /^total sugars$/i,
  /^sodium, na$/i,
  /^fatty acids, total (?:saturated|trans)$/i,
  /^cholesterol$/i,
];

type SlimNutrient = {
  nutrientId?: number;
  nutrientName?: string;
  nutrientNumber?: string;
  unitName?: string;
  value?: number;
};

function keepNutrient(entry: SlimNutrient) {
  if (entry.nutrientId !== undefined && KEPT_NUTRIENT_IDS.has(String(entry.nutrientId))) return true;
  if (entry.nutrientNumber !== undefined && KEPT_NUTRIENT_NUMBERS.has(String(entry.nutrientNumber))) return true;
  const name = entry.nutrientName ?? '';
  return KEPT_NUTRIENT_NAMES.some((pattern) => pattern.test(name));
}

const FOOD_FIELDS = [
  'fdcId',
  'description',
  'brandOwner',
  'brandName',
  'servingSize',
  'servingSizeUnit',
  'householdServingFullText',
  'dataType',
  'gtinUpc',
] as const;

export function slimUsdaFoods<T extends Record<string, unknown>>(foods: T[]): T[] {
  return foods.map((food) => {
    const slim: Record<string, unknown> = {};
    for (const field of FOOD_FIELDS) {
      if (food[field] !== undefined) slim[field] = food[field];
    }
    if (Array.isArray(food.foodMeasures)) {
      slim.foodMeasures = (food.foodMeasures as Array<Record<string, unknown>>).map((measure) => ({
        disseminationText: measure.disseminationText,
        gramWeight: measure.gramWeight,
        measureUnitName: measure.measureUnitName,
        modifier: measure.modifier,
      }));
    }
    if (Array.isArray(food.foodNutrients)) {
      slim.foodNutrients = (food.foodNutrients as SlimNutrient[])
        .filter(keepNutrient)
        .map((entry) => ({
          nutrientId: entry.nutrientId,
          nutrientName: entry.nutrientName,
          nutrientNumber: entry.nutrientNumber,
          unitName: entry.unitName,
          value: entry.value,
        }));
    }
    return slim as T;
  });
}
