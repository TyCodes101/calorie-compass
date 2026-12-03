import type { ParsedFoodItem } from '@/lib/ai/types';
import { compositeDishWords, foodVariantFamilies } from './lexicon';
import type { FoodIntentSpec, TrustViolation } from './types';

const synonyms: Record<string, string[]> = {
  egg: ['egg', 'eggs'], eggs: ['egg', 'eggs'],
  fries: ['fries', 'french fries'], 'french fries': ['fries', 'french fries'],
  soda: ['soda', 'pop', 'soft drink'], pop: ['soda', 'pop', 'soft drink'],
  yogurt: ['yogurt', 'yoghurt'], yoghurt: ['yogurt', 'yoghurt'],
  beans: ['beans', 'bean'], bean: ['beans', 'bean'],
  asaparagud: ['asparagus'],
};
const nonFoodIntentWords = new Set([
  'and', 'with', 'for', 'the', 'a', 'an', 'of', 'to', 'in', 'on', 'had', 'ate', 'meal',
  'bigger', 'plate', 'combo', 'meal', 'order', 'large', 'medium', 'small', 'extra', 'double',
]);

function normalize(text: string) {
  return text.toLowerCase().replace(/[’']/g, '').replace(/[^a-z0-9%]+/g, ' ').replace(/\s+/g, ' ').trim();
}

function tokens(text: string) {
  return new Set(normalize(text).split(' ').filter(Boolean));
}

function containsPhrase(text: string, phrase: string) {
  return ` ${normalize(text)} `.includes(` ${normalize(phrase)} `);
}

function candidateHaystack(item: ParsedFoodItem) {
  return [item.food_name, item.source_name, item.notes].filter(Boolean).join(' ');
}

function candidateVariantText(item: ParsedFoodItem) {
  return item.food_name;
}

function matchingVariantGroup(text: string, groups: readonly (readonly string[])[]) {
  return groups.findIndex((group) => group.some((variant) => containsPhrase(text, variant)));
}

function singularize(value: string) {
  if (value.endsWith('ies') && value.length > 4) return `${value.slice(0, -3)}y`;
  if (/(?:oes|ches|shes|xes|zes|sses)$/.test(value) && value.length > 4) return value.slice(0, -2);
  if (value.endsWith('s') && value.length > 3) return value.slice(0, -1);
  return value;
}

function isSingleCharacterTypo(left: string, right: string) {
  if (left.length < 4 || right.length < 4 || Math.abs(left.length - right.length) > 1) return false;
  let leftIndex = 0;
  let rightIndex = 0;
  let edits = 0;
  while (leftIndex < left.length && rightIndex < right.length) {
    if (left[leftIndex] === right[rightIndex]) {
      leftIndex += 1;
      rightIndex += 1;
      continue;
    }
    edits += 1;
    if (edits > 1) return false;
    if (left.length > right.length) leftIndex += 1;
    else if (right.length > left.length) rightIndex += 1;
    else {
      leftIndex += 1;
      rightIndex += 1;
    }
  }
  if (leftIndex < left.length || rightIndex < right.length) edits += 1;
  return edits === 1;
}

function containsComposite(text: string, phrase: string) {
  if (containsPhrase(text, phrase)) return true;
  if (phrase.includes(' ')) return false;
  return [...tokens(text)].some((token) => singularize(token) === singularize(phrase));
}

export function checkIdentity(spec: FoodIntentSpec, item: ParsedFoodItem, requestText?: string): TrustViolation[] {
  const candidate = candidateHaystack(item);
  const candidateName = item.food_name;
  const candidateNameTokens = [...tokens(candidateName)];
  const queryText = spec.normalizedText;
  const violations: TrustViolation[] = [];
  const candidateTokens = tokens(candidate);
  const head = normalize(spec.headFood ?? '');
  const headAlternatives = synonyms[head] ?? [head];

  const headFound = (spec.restaurant === 'Subway' && ['sub', 'sandwich'].includes(head))
    || [...candidateTokens].some((word) => headAlternatives.some((alternative) => {
    const wanted = normalize(alternative);
    return word === wanted || singularize(word) === singularize(wanted);
    }))
    || candidateNameTokens.some((word) => isSingleCharacterTypo(head, word));
  const requestedBrandTokens = tokens(spec.restaurant ?? spec.brand ?? '');
  const hasAnyRequestedFoodAnchor = [...tokens(queryText)].some((word) => {
    if (word.length < 3 || nonFoodIntentWords.has(word) || requestedBrandTokens.has(word)) return false;
    const normalizedWord = singularize(word);
    return [...candidateTokens].some((candidateWord) => singularize(candidateWord) === normalizedWord);
  });
  if (head && !headFound && !hasAnyRequestedFoodAnchor) {
    violations.push({ code: 'ID', reason: 'candidate_missing_requested_food' });
  }
  if (/\b(?:this|that)\s+(?:one|meal|item)\b|^\s*i\s+used\b/i.test(spec.rawText)) {
    violations.push({ code: 'ID', reason: 'correction_missing_food_context' });
  }

  for (const word of compositeDishWords) {
    const requestedComposite = containsComposite(queryText, word)
      || (!word.includes(' ') && [...tokens(queryText)].some((token) => isSingleCharacterTypo(token, normalize(word))));
    const impliedSubwayFormat = spec.restaurant === 'Subway' && ['sub', 'sandwich'].includes(word)
      && /\b(?:6\s*(?:inch|in)|footlong|subway)\b/i.test(queryText);
    const impliedArbysSandwich = normalize(spec.restaurant ?? '') === 'arbys'
      && word === 'sandwich'
      && /\broast beef\b/i.test(queryText);
    if (impliedSubwayFormat || impliedArbysSandwich) continue;
    if (containsComposite(candidateName, word) && !requestedComposite) {
      violations.push({ code: 'ID', reason: `candidate_added_composite:${word}` });
      break;
    }
  }

  for (const family of foodVariantFamilies) {
    const variantContext = `${queryText} ${candidateVariantText(item)}`;
    if (!family.appliesTo.some((food) => containsPhrase(variantContext, food))) continue;
    const requestedGroup = matchingVariantGroup(requestText ?? spec.rawText, family.groups);
    const candidateGroup = matchingVariantGroup(candidateVariantText(item), family.groups);
    if (requestedGroup >= 0 && requestedGroup !== candidateGroup) {
      violations.push({ code: 'VAR', reason: `variant_mismatch:${family.name}` });
    } else if (requestedGroup < 0 && candidateGroup >= 0) {
      const isDocumentedDefault = family.defaults.includes(candidateGroup as never);
      violations.push({ code: 'VAR', reason: isDocumentedDefault ? `assumed_default_variant:${family.name}` : `unspecified_variant:${family.name}` });
    }
  }

  const requestedBrand = spec.restaurant ?? spec.brand;
  if (requestedBrand) {
    const normalizedBrand = normalize(requestedBrand);
    const aliases = normalizedBrand.includes('mcdonald') ? ['mcdonalds', 'mcdonald']
      : normalizedBrand.includes('coca') || normalizedBrand.includes('cola') ? ['coca cola', 'coke']
        : [normalizedBrand];
    if (!aliases.some((alias) => containsPhrase(candidate, alias))) {
      violations.push({
        code: candidate.trim() ? 'SUBST' : 'BRAND',
        reason: candidate.trim() ? 'brand_or_restaurant_substitution' : 'requested_brand_not_found',
      });
    }
  }

  return [...new Map(violations.map((violation) => [`${violation.code}:${violation.reason}`, violation])).values()];
}
