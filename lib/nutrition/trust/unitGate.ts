import type { ParsedFoodItem } from '@/lib/ai/types';
import { householdPortionDefaults, productNamesContainingUnits } from './lexicon';
import type { FoodIntentSpec, TrustViolation } from './types';

const numberWords: Record<string, number> = {
  a: 1, an: 1, one: 1, two: 2, couple: 2, three: 3, four: 4, five: 5, six: 6,
  seven: 7, eight: 8, nine: 9, ten: 10, dozen: 12,
};
const fluidFoods = /\b(?:coffee|soda|cola|juice|milk|water|beer|wine|shake|smoothie|tea|latte|espresso|drink|beverage)\b/i;
const householdUnits = new Set(['bowl', 'plate', 'handful', 'piece', 'scoop', 'serving', 'some', 'bit', 'slice', 'can', 'bottle', 'shot', 'cup']);

export type ParsedFoodQuantity = {
  quantity: number | null;
  unit: string | null;
  range: [number, number] | null;
  requiresReview: boolean;
  isProductName: boolean;
};

function productNameBeforeQuantity(text: string) {
  const normalized = text.toLowerCase().replace(/[’']/g, '').replace(/&/g, ' and ').replace(/[-–]/g, ' ').replace(/[^a-z0-9 ]/g, ' ').replace(/\s+/g, ' ').trim();
  if (/\bpint\b/.test(normalized) && /\b(?:guinness|ale|lager|beer|stout|brewery)\b/.test(normalized)) return true;
  return productNamesContainingUnits.some((entry) => normalized.includes(entry));
}

function numberValue(value: string) {
  const normalized = value.trim().toLowerCase().replace(/-/g, ' ');
  if (numberWords[normalized] !== undefined) return numberWords[normalized]!;
  if (/^\d+\s+\d+\s*\/\s*\d+$/.test(normalized)) {
    const [whole, fraction] = normalized.match(/\d+/g)!.map(Number);
    const denominator = Number(normalized.split('/')[1]);
    return whole! + fraction! / denominator;
  }
  const fraction = normalized.match(/^(\d+)\s*\/\s*(\d+)$/);
  if (fraction) return Number(fraction[1]) / Number(fraction[2]);
  const mixedGlyph = normalized.match(/^(\d+)\s*½$/);
  if (mixedGlyph) return Number(mixedGlyph[1]) + 0.5;
  if (normalized === '½' || normalized === 'half' || normalized === 'one half') return 0.5;
  const n = Number(normalized);
  return Number.isFinite(n) ? n : null;
}

function normalizedFoodQuery(text: string) {
  return text.toLowerCase().replace(/[’']/g, '').replace(/[^a-z0-9½./-]+/g, ' ').replace(/\s+/g, ' ').trim();
}

export function parseFoodQuantity(text: string): ParsedFoodQuantity {
  if (productNameBeforeQuantity(text)) {
    const normalizedProductText = normalizedFoodQuery(text);
    const count = normalizedProductText.match(/^(a|an|one|two|three|four|five|six|seven|eight|nine|ten|\d+(?:\.\d+)?)\b/)
      ?? normalizedProductText.match(/\b(\d+(?:\.\d+)?)(?:\s*(?:tbsp|tsp|oz|g|ml|cup|cups))?\s*$/);
    return { quantity: count ? numberValue(count[1]!) : null, unit: null, range: null, requiresReview: false, isProductName: true };
  }
  const normalized = normalizedFoodQuery(text);
  const range = normalized.match(/\b(\d+(?:\.\d+)?|one|two|three|four|five)\s*(?:-|to)\s*(\d+(?:\.\d+)?|one|two|three|four|five)\b/);
  if (range) {
    const low = numberValue(range[1]!);
    const high = numberValue(range[2]!);
    const unit = normalized.match(/\b(?:cups?|tbsp|tsp|oz|ounces?|g|grams?|ml|slices?|pieces?|eggs?|cookies?|tenders?|wings?|bagels?)\b/)?.[0] ?? null;
    return { quantity: low !== null && high !== null ? (low + high) / 2 : null, unit, range: low !== null && high !== null ? [low, high] : null, requiresReview: true, isProductName: false };
  }
  const patterns: Array<[RegExp, (match: RegExpMatchArray) => number | null, boolean]> = [
    [/\b(?:a few|few)\b/, () => 3, true],
    [/\b(?:a couple|couple of)\b/, () => 2, false],
    [/\b(?:a dozen|dozen)\b/, () => 12, false],
    [/\bone and a half\b/, () => 1.5, false],
    [/\b(\d+)\s+1\s*\/\s*2\b/, (m) => Number(m[1]) + 0.5, false],
    [/\b(\d+)\s*½\b/, (m) => Number(m[1]) + 0.5, false],
    [/\b(\d+)\s*\/\s*(\d+)\b/, (m) => Number(m[1]) / Number(m[2]), false],
    [/(?:^|\s)(half|½|0\.5)(?=\s|$)/, () => 0.5, false],
    [/(?:^|\s)(a|an|one|two|three|four|five|six|seven|eight|nine|ten|dozen|\d+(?:\.\d+)?)(?=\s|[a-z]|$)/, (m) => numberValue(m[1]!), false],
  ];
  let quantity: number | null = null;
  let requiresReview = false;
  for (const [pattern, read, review] of patterns) {
    const match = normalized.match(pattern);
    if (match) { quantity = read(match); requiresReview = review; break; }
  }
  const unit = normalized.match(/\b(?:fluid ounces?|fl oz|ounces?|oz|grams?|g|milliliters?|ml|liters?|l|cups?|tablespoons?|tbsp|teaspoons?|tsp|slices?|pieces?|eggs?|cookies?|tenders?|wings?|bagels?|bottles?|cans?|bowls?|plates?|handfuls?|scoops?|servings?|pints?|some|bit)\b/)?.[0] ?? null;
  const canonicalUnit = unit?.replace(/^(?:fluid ounces?|fl oz)$/i, 'fl oz').replace(/^(?:ounces?|oz)$/i, fluidFoods.test(text) ? 'fl oz' : 'oz');
  return { quantity, unit: canonicalUnit ?? null, range: null, requiresReview, isProductName: false };
}

function sourceSupportsRequestedPortion(item: ParsedFoodItem) {
  const basis = item.nutrition_basis;
  return Boolean((basis?.provider_weight_grams && basis.provider_weight_grams > 0)
    || item.normalizedGrams && item.normalizedGrams > 0
    || basis?.provider_unit && basis.provider_unit !== 'serving'
    || item.source_type === 'OFFICIAL_RESTAURANT' && item.source_name);
}

function basisMismatch(item: ParsedFoodItem) {
  const basis = item.nutrition_basis;
  if (!basis?.base_nutrition || !Number.isFinite(basis.scale_factor)) return false;
  const keys = ['calories', 'protein', 'carbs', 'fat', 'fiber', 'sugar', 'sodium'] as const;
  return keys.some((key) => {
    const expected = basis.base_nutrition[key] * basis.scale_factor;
    const actual = item[key];
    return Math.abs(actual - expected) > Math.max(0.01, Math.abs(expected) * 0.01);
  });
}

export function checkUnitAndBasis(spec: FoodIntentSpec, item: ParsedFoodItem, requestText = ''): TrustViolation[] {
  const text = `${requestText} ${spec.rawText}`.trim();
  const parsed = parseFoodQuantity(text);
  if (parsed.isProductName) return basisMismatch(item) ? [{ code: 'BASIS', reason: 'nutrition_basis_total_mismatch' }] : [];
  const violations: TrustViolation[] = [];
  if (parsed.requiresReview) violations.push({ code: 'QTY', reason: parsed.range ? 'quantity_range_midpoint' : 'quantity_few_approximation' });
  if (parsed.quantity !== null && parsed.quantity > 0) {
    const itemQuantity = item.userQuantity ?? item.quantity;
    const itemUnit = (item.userUnit ?? item.unit).toLowerCase();
    const countableRequested = parsed.unit && /^(?:egg|eggs|slice|slices|piece|pieces|cookie|cookies|bottle|bottles|can|cans|serving|servings|bar|bars)$/.test(parsed.unit);
    if (countableRequested && Math.abs(itemQuantity - parsed.quantity) > 0.01 && itemUnit !== 'serving') {
      violations.push({ code: 'QTY', reason: 'requested_quantity_mismatch' });
    }
  }
  const itemUnit = (item.userUnit ?? item.unit).toLowerCase().replace(/\./g, '').trim();
  if ((parsed.unit === 'oz' && fluidFoods.test(text) && itemUnit !== 'fl oz')
    || (parsed.unit === 'fl oz' && /^(?:oz|ounce|ounces|g|gram|grams)$/.test(itemUnit))) {
    violations.push({ code: 'UNIT', reason: 'fluid_ounce_unit_should_be_fl_oz' });
  }
  const requestedHouseholdUnit = parsed.unit && householdUnits.has(parsed.unit.replace(/s$/, ''));
  if (requestedHouseholdUnit && !sourceSupportsRequestedPortion(item)) {
    const hasDocumentedDefault = householdPortionDefaults.some(({ pattern }) => pattern.test(text));
    violations.push({ code: 'UNIT', reason: hasDocumentedDefault ? 'documented_default_needs_visible_portion' : 'unsupported_household_portion' });
  }
  if (basisMismatch(item)) violations.push({ code: 'BASIS', reason: 'nutrition_basis_total_mismatch' });
  return violations;
}
