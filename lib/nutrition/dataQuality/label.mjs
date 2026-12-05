function withinTolerance(expected, calories, rounding = 0) {
  return Math.abs(expected - calories) <= Math.max(20, calories * 0.2, rounding);
}

export function checkLabelMath(row) {
  const { calories, protein, carbs, fat, fiber = 0, polyols = 0 } = row;
  const values = [calories, protein, carbs, fat, fiber, polyols];
  const expected = 4 * protein + 4 * (carbs - fiber - polyols) + 2 * fiber + 2.4 * polyols + 9 * fat;
  if (values.some((value) => !Number.isFinite(value) || value < 0) || fiber + polyols > carbs) {
    return { code: 'LABEL_MATH', printed: calories, expected };
  }

  const halfStep = (grams) => grams < 5 ? 0.25 : 0.5;
  const rounding = (calories <= 50 ? 2.5 : 5)
    + 4 * halfStep(protein) + 4 * halfStep(carbs) + 9 * halfStep(fat)
    + 2 * halfStep(fiber) + 1.6 * halfStep(polyols);
  if (withinTolerance(expected, calories, rounding)) return null;

  const proteinSnack = /\bprotein (?:bar|pastry)s?\b/i.test(row.canonicalName ?? '');
  const withPossiblePolyols = expected - 1.6 * (carbs - fiber);
  const couldHavePolyols = row.polyols == null && row.brand && proteinSnack && expected > calories
    && withPossiblePolyols <= calories + Math.max(20, calories * 0.2, rounding);
  return { code: couldHavePolyols ? 'LABEL_MATH_POLYOL_SUSPECT' : 'LABEL_MATH', printed: calories, expected };
}

export function checkEnergyDensity(row) {
  if (row.servingGrams == null) return false;
  const beverage = row.servingUnit === 'fl oz'
    || /\b(?:drink|soda|latte|shake|tea|coffee|lemonade|frappuccino|smoothie)s?\b/i.test(row.canonicalName);
  const thickBeverage = /\b(?:shake|frappuccino|smoothie)s?\b/i.test(row.canonicalName);
  const limit = beverage ? (thickBeverage ? 2 : 1.2) : 9;
  return !Number.isFinite(row.servingGrams) || row.servingGrams <= 0
    || row.calories / row.servingGrams > limit
    || row.protein + row.carbs + row.fat > row.servingGrams;
}

export function validGtin(value) {
  if (typeof value !== 'string' || !/^(?:\d{8}|\d{12,14})$/.test(value)) return false;
  let sum = 0;
  for (let index = value.length - 2, weight = 3; index >= 0; index--, weight = 4 - weight) {
    sum += Number(value[index]) * weight;
  }
  return (10 - sum % 10) % 10 === Number(value.at(-1));
}