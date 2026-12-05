import type { MealAssistantItem } from '@/lib/ai/mealAssistantSchema';

/**
 * "3 slices of pizza" sometimes comes back from the parser with one slice's calories (285 kcal for
 * three). For counted foods with a well-known minimum per unit, an estimate that only covers one
 * unit is scaled up to the person's count. Only fires when the total is below what the count could
 * possibly be, and at least what one unit is, so a real light version is left alone.
 */
type UnitFloor = { match: RegExp; unit?: RegExp; minPerUnit: number };

const unitFloors: UnitFloor[] = [
  { match: /\bpizza\b|\bza\b|\bhot.?n.?ready\b/, unit: /\bslices?\b|\bpieces?\b/, minPerUnit: 230 },
  { match: /\bsushi\b|\broll\b/, unit: /\brolls?\b/, minPerUnit: 200 },
  { match: /\bburritos?\b/, minPerUnit: 400 },
  { match: /\btacos?\b/, minPerUnit: 140 },
  { match: /\bice cream\b|\bgelato\b/, unit: /\bscoops?\b/, minPerUnit: 120 },
  { match: /\bbread\b|\btoast\b/, unit: /\bslices?\b/, minPerUnit: 60 },
  { match: /\bbagels?\b/, minPerUnit: 220 },
  { match: /\bdonuts?\b|\bdoughnuts?\b/, minPerUnit: 180 },
  { match: /\bburgers?\b|\bcheeseburgers?\b|\bbig mac\b|\bwhopper\b/, minPerUnit: 250 },
  { match: /\bhot dogs?\b/, minPerUnit: 150 },
  { match: /\bbeers?\b|\blagers?\b|\bipa\b/, unit: /\b(?:bottles?|cans?|pints?|beers?)\b/, minPerUnit: 90 },
  { match: /\beggs?\b/, unit: /\beggs?\b|\blarge\b|\bwhole\b/, minPerUnit: 60 },
];

export function withPlausibleCount(item: MealAssistantItem): MealAssistantItem {
  const estimate = item.estimate;
  const count = item.quantity;
  if (!estimate || !(count >= 2) || count > 24 || item.action === 'remove') return item;
  const name = `${item.brand ?? ''} ${item.name}`.toLowerCase();
  const unit = (item.unit ?? '').toLowerCase();
  if (/\b(?:g|grams?|oz|ounces?|ml|cups?|tbsp|tsp|lbs?|kg)\b/.test(unit)) return item;
  if (/\b(?:light|lite|mini|diet|keto|thin)\b/.test(name)) return item;
  const floor = unitFloors.find((entry) => entry.match.test(name) && (!entry.unit || entry.unit.test(`${unit} ${name}`)));
  if (!floor) return item;
  const total = estimate.calories;
  if (total >= floor.minPerUnit * count * 0.75 || total < floor.minPerUnit * 0.75) return item;
  const scale = (value: number | null | undefined) => (typeof value === 'number' ? Math.round(value * count * 10) / 10 : value);
  return {
    ...item,
    estimate: {
      ...estimate,
      grams: scale(estimate.grams) ?? null,
      calories: Math.round(total * count),
      protein: scale(estimate.protein) as number,
      carbs: scale(estimate.carbs) as number,
      fat: scale(estimate.fat) as number,
    },
  };
}
