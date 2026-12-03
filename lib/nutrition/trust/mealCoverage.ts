import type { ParsedFoodItem } from '@/lib/ai/types';
import { foodTrustReason } from './reasons';
import type { TrustViolation } from './types';

const foodAnchors = [
  'egg', 'eggs', 'egg whites', 'apple', 'banana', 'orange juice', 'orange', 'peanut butter', 'jelly', 'bread', 'chicken', 'beef', 'pork', 'turkey', 'fish', 'salmon', 'tuna', 'shrimp', 'bacon', 'burger', 'fries', 'rice', 'pasta', 'noodles', 'oats', 'oatmeal', 'quinoa', 'beans', 'lentils', 'potato', 'corn', 'cheese', 'milk', 'oat milk', 'almond milk', 'yogurt', 'yoghurt', 'lettuce', 'tomato', 'broccoli', 'carrot', 'spinach', 'salad', 'dressing', 'ranch', 'mayo', 'butter', 'sugar', 'coffee', 'tea', 'juice', 'cereal', 'cookie', 'cookies', 'wing', 'wings', 'tender', 'tenders', 'pizza', 'soup', 'sandwich', 'wrap', 'burrito', 'bowl', 'salsa', 'avocado', 'cream', 'sour cream', 'sauce', 'hummus', 'pita', 'toast', 'bagel', 'muffin', 'pancake', 'waffle', 'steak', 'shrimp', 'sausage', 'ham', 'chocolate', 'shake', 'protein shake', 'smoothie',
] as const;

const compositeComponents: Record<string, string[]> = {
  'pb&j': ['bread', 'peanut butter', 'jelly'],
  blt: ['bacon', 'lettuce', 'tomato', 'bread'],
  'mac and cheese': ['pasta', 'cheese'],
  'fried rice': ['rice'],
  'burrito bowl': ['rice', 'beans'],
};

const negationPattern = /\b(?:no|without|hold|hold the|skip)\s+(?:the\s+)?([a-z]+(?:\s+[a-z]+)?)/gi;
const ignoredModifiers = new Set(['bun', 'salt', 'ice', 'oil']);

function normalize(text: string) {
  return text.toLowerCase().replace(/[’']/g, '').replace(/\boj\b/g, 'orange juice').replace(/\bchkn\b/g, 'chicken').replace(/\bcheeseburgers?\b/g, (word) => word.replace(/cheese/, 'cheese ')).replace(/[^a-z0-9&]+/g, ' ').replace(/\s+/g, ' ').trim();
}

function singular(word: string) {
  if (word.endsWith('ies') && word.length > 4) return `${word.slice(0, -3)}y`;
  if (word.endsWith('s') && word.length > 3) return word.slice(0, -1);
  return word;
}

function hasTerm(text: string, term: string) {
  const normalizedText = normalize(text);
  const normalizedTerm = normalize(term);
  const aliases: Record<string, string[]> = { mayo: ['mayonnaise'], mayonnaise: ['mayo'], fries: ['french fries'], 'orange juice': ['oj'] };
  const forms = [normalizedTerm, ...(aliases[normalizedTerm] ?? [])];
  return forms.some((form) => {
    if (` ${normalizedText} `.includes(` ${form} `)) return true;
    const tokens = normalizedText.split(' ');
    const wanted = form.split(' ');
    return tokens.some((token, index) => wanted.length === 1
      ? singular(token) === singular(form)
      : tokens.slice(index, index + wanted.length).map(singular).join(' ') === wanted.map(singular).join(' '));
  });
}

function termsIn(text: string) {
  const found = foodAnchors.filter((term) => hasTerm(text, term));
  return found.filter((term) => !found.some((other) => other.length > term.length && other.split(' ').includes(term)));
}

function requestedTerms(text: string) {
  const normalized = normalize(text);
  negationPattern.lastIndex = 0;
  const forbidden = [...normalized.matchAll(negationPattern)].map((match) => match[1]!.trim());
  const withoutNegated = forbidden.reduce((value, term) => value.replace(new RegExp(`\\b${term.replace(/\s+/g, '\\s+')}\\b`, 'gi'), ' '), normalized);
  const terms = termsIn(withoutNegated);
  const lowered = normalized.replace(/\s+/g, '');
  const composite = Object.keys(compositeComponents).find((key) => lowered.includes(key.replace(/\s+/g, '')));
  return { terms, forbidden, composite, normalized };
}

function demote(item: ParsedFoodItem, code: 'MOD' | 'HALLUC') {
  const reason = foodTrustReason(code);
  return {
    ...item,
    confidence_label: 'Needs Review' as const,
    is_trusted: false,
    review_status: 'required' as const,
    review_reason: item.review_reason ?? reason,
    notes: item.notes?.includes(reason) ? item.notes : [item.notes, reason].filter(Boolean).join(' '),
    trust_violations: [...new Set([...(item.trust_violations ?? []), code])],
    trust_trace: process.env.FOOD_PIPELINE_DEBUG === '1'
      ? { action: 'demoted' as const, failure_codes: [...new Set([...(item.trust_violations ?? []), code])], source: item.provider_used ?? item.source_name ?? null }
      : item.trust_trace,
  } as ParsedFoodItem;
}

function missingFoodPlaceholder(term: string): ParsedFoodItem {
  const reason = foodTrustReason('DROP');
  return {
    food_name: term,
    quantity: 1,
    unit: 'serving',
    calories: 0,
    protein: 0,
    carbs: 0,
    fat: 0,
    fiber: 0,
    sugar: 0,
    sodium: 0,
    is_trusted: false,
    source_type: null,
    source_name: null,
    confidence_label: 'Needs Review',
    review_status: 'required',
    review_reason: reason,
    notes: reason,
    trust_violations: ['DROP'],
  };
}

export type MealCoverageResult = {
  items: ParsedFoodItem[];
  clarification: string | null;
  missingTerms: string[];
  violations: TrustViolation[];
};

/** Final assistant-boundary guard for named food coverage and unrequested add-ins. */
export function auditMealCoverage(userText: string, items: ParsedFoodItem[]): MealCoverageResult {
  const request = requestedTerms(userText);
  const violations: TrustViolation[] = [];
  const kept: ParsedFoodItem[] = [];
  let removedForbidden = false;

  for (const item of items) {
    const candidate = normalize(item.food_name);
    const forbidden = request.forbidden.find((term) => hasTerm(candidate, term) && !ignoredModifiers.has(term));
    if (forbidden) {
      removedForbidden = true;
      violations.push({ code: 'MOD', reason: `negated_ingredient_present:${forbidden}` });
      continue;
    }
    const candidateTerms = termsIn(candidate);
    const implicitCompositeWords = request.composite ? ['sandwich', 'bowl', 'salad', 'wrap', 'smoothie', 'parfait'] : [];
    const brandedMenuRecord = /\b(?:chipotle|chick fil a|subway|mcdonald|wendy|burger king|taco bell|panda express|domino|panera|kfc|qdoba|arbys|dunkin)\b/i.test(normalize(userText));
    const unrequested = brandedMenuRecord ? undefined : candidateTerms.find((term) => !request.terms.some((requested) => hasTerm(requested, term))
      && !compositeComponents[request.composite ?? '']?.includes(term)
      && !implicitCompositeWords.includes(term));
    if (unrequested) {
      violations.push({ code: 'HALLUC', reason: `unrequested_food_component:${unrequested}` });
      continue;
    }
    const addOn = candidateTerms.find((term) => request.terms.some((requested) => hasTerm(requested, term) || hasTerm(term, requested)) && /\b(?:extra|double)\b/i.test(userText) && !/\b(?:extra|double|2x|double portion)\b/i.test(candidate));
    if (addOn) {
      violations.push({ code: 'MOD', reason: `requested_extra_not_confirmed:${addOn}` });
      kept.push(demote(item, 'MOD'));
      continue;
    }
    if (/\bdouble\b/i.test(userText) && !/\b(?:double|extra|2x)\b/i.test(candidate) && (hasTerm(candidate, 'burger') || hasTerm(candidate, 'chicken') || hasTerm(candidate, 'cheese'))) {
      violations.push({ code: 'MOD', reason: 'double_portion_not_confirmed' });
      kept.push(demote(item, 'MOD'));
      continue;
    }
    const lightModifier = userText.match(/\blight\s+([a-z]+)\b/i)?.[1];
    if (lightModifier && hasTerm(candidate, lightModifier) && !/\b(?:light|lite|half)\b/i.test(candidate)) {
      violations.push({ code: 'MOD', reason: `light_modifier_not_confirmed:${lightModifier}` });
      kept.push(demote(item, 'MOD'));
      continue;
    }
    if (/\bon the side\b.*\bused half\b/i.test(userText) && candidateTerms.includes('dressing') && !/\bhalf\b/i.test(candidate)) {
      violations.push({ code: 'MOD', reason: 'side_dressing_half_portion_not_confirmed' });
      kept.push(demote(item, 'MOD'));
      continue;
    }
    kept.push(item);
  }

  const matchedTerms = new Set(kept.flatMap((item) => termsIn(item.food_name)));
  const missingTerms = request.terms.filter((term) => ![...matchedTerms].some((matched) => hasTerm(matched, term)));
  const compositeCovered = Boolean(request.composite && items.length > 0);
  const clarification = removedForbidden
    ? 'I left out an ingredient you said to skip. What should I use instead?'
    : items.length > 0 && kept.length === 0
        ? 'I could not confirm the foods in that meal. What should I log?'
        : null;
  if (missingTerms.length > 0) violations.push({ code: 'DROP', reason: `requested_food_missing:${missingTerms.join(',')}` });
  const uncovered = compositeCovered ? [] : missingTerms;
  return { items: [...kept, ...uncovered.map(missingFoodPlaceholder)], clarification, missingTerms, violations };
}
