import type { FoodSearchResult } from '@/lib/food-search';
import { detectBrands, normalizeBrandText, recordHasBrand } from '@/lib/nutrition/trust/brandLexicon';
import { namedWordsInQuery } from '@/lib/nutrition/trust/foodVocabulary';
import type { NormalizedFoodQuery } from '@/lib/nutrition/types';

type SearchSource = 'package' | 'restaurant' | 'generic' | 'composite';

export function searchSourceFor(query: NormalizedFoodQuery): SearchSource {
  const brand = findSearchBrand(query);
  if (brand?.kind === 'restaurant') return 'restaurant';
  if (/\b(?:peanut butter and jelly|jack and coke|captain morgan and coke|chips and queso)\b/i.test(query.normalizedText)) {
    return 'composite';
  }
  if (query.brandHint || namedWordsInQuery(query.searchText).length) return 'package';
  return 'generic';
}

function findSearchBrand(query: NormalizedFoodQuery) {
  return [...detectBrands(query.normalizedText), ...detectBrands(query.searchText)].find(({ canonical }) => canonical === query.brandHint);
}

function personal(result: FoodSearchResult) {
  return result.sourceLabel === 'Custom' || result.sourceLabel === 'Favorite' || result.sourceLabel === 'Recent';
}

function sourcePriority(result: FoodSearchResult) {
  if (personal(result)) return 0;
  if (result.barcode || result.id.startsWith('catalog:')) return 1;
  if (result.providerId === 'usda-fdc') return 2;
  if (result.providerId === 'fatsecret') return 3;
  if (result.providerId === 'open-food-facts') return 4;
  return 5;
}

export function routeSearchSources(query: NormalizedFoodQuery, results: FoodSearchResult[]): FoodSearchResult[] {
  const source = searchSourceFor(query);
  const brand = findSearchBrand(query);
  const matchingBrand = (result: FoodSearchResult) => brand && recordHasBrand(brand, [result.brand, result.restaurant, result.name].filter(Boolean).join(' '));
  const typedName = normalizeBrandText(query.normalizedText);
  const exactMarketName = (result: FoodSearchResult) => Boolean(result.brand
    && (typedName === normalizeBrandText(`${result.brand} ${result.name}`)
      || (typedName.includes(normalizeBrandText(result.brand)) && typedName === normalizeBrandText(result.name))));
  const brandOnly = Boolean(brand && [brand.canonical, ...brand.aliases].some((name) => typedName === normalizeBrandText(name)));

  if (source === 'restaurant') {
    const chain = normalizeBrandText(brand?.canonical ?? '');
    return results.filter((result) => personal(result) || (matchingBrand(result)
      && ((exactMarketName(result) && result.providerId === 'open-food-facts')
        || (result.sourceType === 'OFFICIAL_RESTAURANT' && query.requestedModifiers.length > 0
          && result.items.some((item) => item.modifier_resolution === 'unresolved'))
        || (!result.estimated && !result.needsReview && (brandOnly || result.sourceType === 'OFFICIAL_RESTAURANT'
          || (result.providerId === 'fatsecret' && normalizeBrandText(result.brand ?? '') === chain))))))
      .sort((left, right) => sourcePriority(left) - sourcePriority(right));
  }

  if (source === 'package' && brand) {
    const exact = results.filter((result) => personal(result)
      || (matchingBrand(result) && (exactMarketName(result) || !result.estimated && !result.needsReview)));
    const available = exact.length && brandOnly ? results.filter((result) => personal(result) || matchingBrand(result)) : exact;
    return available
      .sort((left, right) => Number(left.needsReview || left.estimated) - Number(right.needsReview || right.estimated)
        || Number(exactMarketName(right)) - Number(exactMarketName(left))
        || sourcePriority(left) - sourcePriority(right));
  }

  if (source === 'generic') {
    return results.filter((result) => personal(result) || exactMarketName(result)
      || (!result.brand && !result.restaurant && result.sourceType !== 'OFFICIAL_RESTAURANT'));
  }
  if (source === 'composite') {
    return results.filter((result) => personal(result) || (!result.brand && !result.restaurant))
      .map((result) => personal(result) ? result : {
        ...result,
        estimated: true,
        sourceLabel: 'Estimated',
        reason: 'Uses the listed portion for a standard preparation. Adjust for your recipe.',
        items: result.items.map((item) => ({ ...item, confidence_label: 'Estimated', is_trusted: false })),
      });
  }
  return results;
}
