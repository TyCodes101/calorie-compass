import type { ParsedFoodItem } from '@/lib/ai/types';

/**
 * One ranking of where nutrition came from, used everywhere a record competes with an AI estimate.
 * Higher rungs win for the same food. The AI may change how much was eaten, never the per-serving
 * label of a barcode, exact branded, official restaurant or user-corrected record.
 */
export type SourceRung =
  | 'user_correction'
  | 'barcode'
  | 'branded_exact'
  | 'restaurant_official'
  | 'catalog_verified'
  | 'usda_generic'
  | 'provider_generic'
  | 'ai_estimate';

const order: SourceRung[] = [
  'user_correction',
  'barcode',
  'branded_exact',
  'restaurant_official',
  'catalog_verified',
  'usda_generic',
  'provider_generic',
  'ai_estimate',
];

export function outranks(a: SourceRung, b: SourceRung) {
  return order.indexOf(a) < order.indexOf(b);
}

/** Rungs whose per-serving numbers an AI estimate may never replace. */
export const labelRungs: ReadonlySet<SourceRung> = new Set(['user_correction', 'barcode', 'branded_exact', 'restaurant_official']);

export function rungOf(item: Pick<ParsedFoodItem, 'source_type' | 'match_type' | 'provider_used' | 'source_name' | 'confidence_label'>): SourceRung {
  const provider = `${item.provider_used ?? ''} ${item.source_name ?? ''}`.toLowerCase();
  if (item.source_type === 'AI_ESTIMATE' || item.match_type === 'ai_estimate' || item.match_type === 'generic_estimate') return 'ai_estimate';
  if (/learned|custom|favorite/.test(provider)) return 'user_correction';
  if (item.match_type === 'exact_barcode') return 'barcode';
  // A package Nutrition Facts panel the person scanned and confirmed: same authority as a barcode record.
  if (/nutrition-label|nutrition label/.test(provider)) return 'barcode';
  if (item.match_type === 'exact_restaurant' || item.source_type === 'OFFICIAL_RESTAURANT') return 'restaurant_official';
  if (item.match_type === 'exact_branded') return 'branded_exact';
  if (/catalog|verified-local|local verified/.test(provider)) return 'catalog_verified';
  if (/usda/.test(provider)) return 'usda_generic';
  return 'provider_generic';
}

/**
 * "the 42 gram fairlife shake" names a protein line, not 42 g of shake. True when the stated grams
 * match the record's protein per serving, so the amount should be one serving, not a weight.
 */
export function gramsNameProteinLine(statedGrams: number | null | undefined, record: Pick<ParsedFoodItem, 'protein' | 'quantity' | 'nutrition_basis'>) {
  if (!statedGrams || statedGrams < 10 || statedGrams > 60) return false;
  const basis = record.nutrition_basis;
  const perServingProtein = basis?.base_nutrition?.protein ?? record.protein;
  return perServingProtein >= 10 && Math.abs(perServingProtein - statedGrams) <= 2;
}
