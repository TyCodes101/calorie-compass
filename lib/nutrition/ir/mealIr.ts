import { normalizeBrandText } from '@/lib/nutrition/trust/brandLexicon';
import { correctFoodQuery } from '@/lib/nutrition/trust/foodVocabulary';

/**
 * The Meal IR: one typed record per food the person named. Fields read for certain from the text are
 * `deterministic` and locked; the AI may only fill what is still empty, and only with words the
 * person used. A `default` is something the pipeline assumed and must say so in the item's note.
 */
export type IrSource = 'deterministic' | 'llm' | 'context' | 'default';
export type IrField<T> = { value: T; source: IrSource; span?: [number, number] } | null;

export type IrRoute = 'package' | 'restaurant' | 'generic' | 'composite';
export type IrSize = 'kids' | 'mini' | 'small' | 'medium' | 'large' | 'extra_large' | 'family' | 'tall' | 'grande' | 'venti' | 'trenta' | string;
export type IrFatLevel = 'nonfat' | 'lowfat' | 'reduced' | 'whole' | string;

export type MealIrItem = {
  id: string;
  /** The person's words for this item. */
  text: string;
  route: IrRoute;
  food: IrField<string>;
  brand: IrField<string>;
  product: IrField<string>;
  variant: IrField<string>;
  size: IrField<IrSize>;
  count: IrField<number>;
  amount: IrField<{ qty: number; unit: string }>;
  fraction: IrField<number>;
  wholeItem: IrField<boolean>;
  preparation: IrField<string>;
  fatLevel: IrField<IrFatLevel>;
  nutrientLine: IrField<{ nutrient: 'protein'; grams: number }>;
  modifiers: Array<{ type: string; value: string; source: IrSource }>;
  components?: MealIrItem[];
  llmPortion?: { grams: number | null; kcal: number | null };
};

export const identityFields = ['brand', 'product', 'variant', 'size', 'preparation', 'fatLevel'] as const;
export type IdentityField = (typeof identityFields)[number];

export function field<T>(value: T, source: IrSource, span?: [number, number]): NonNullable<IrField<T>> {
  return span ? { value, source, span } : { value, source };
}

export function emptyIrItem(id: string, text: string): MealIrItem {
  return {
    id, text, route: 'generic', food: null, brand: null, product: null, variant: null, size: null, count: null,
    amount: null, fraction: null, wholeItem: null, preparation: null, fatLevel: null, nutrientLine: null, modifiers: [],
  };
}

/** Size words and the words people use for them, as the person would type them. */
const sizeWords: Record<string, string[]> = {
  kids: ['kids', 'kid', 'kid size', 'kids size', 'childrens', 'cub'],
  mini: ['mini', 'minis', 'fun size', 'fun sized', 'bite size', 'bite sized', 'snack size'],
  small: ['small', 'sm'],
  medium: ['medium', 'med', 'regular'],
  large: ['large', 'lg', 'big'],
  extra_large: ['extra large', 'xl', 'x large'],
  family: ['family size', 'family'],
  tall: ['tall'],
  grande: ['grande'],
  venti: ['venti'],
  trenta: ['trenta'],
};

const fatLevelWords: Record<string, string[]> = {
  nonfat: ['nonfat', 'non fat', 'fat free', 'skim', '0 percent', 'zero fat'],
  lowfat: ['lowfat', 'low fat', '1 percent', 'light'],
  reduced: ['reduced fat', '2 percent'],
  whole: ['whole milk', 'whole', 'full fat', '4 percent'],
};

function grounded(phrase: string, haystack: string) {
  const needle = normalizeBrandText(phrase).trim();
  if (!needle) return false;
  if (haystack.includes(` ${needle} `)) return true;
  const compactNeedle = needle.replace(/\s+/g, '');
  return compactNeedle.length >= 4 && haystack.replace(/\s+/g, '').includes(compactNeedle);
}

/**
 * True when an identity value the AI returned is in the person's words: the value itself, a known
 * spelling of it (size and fat-level synonyms), or a typo/slang fix of what they typed. "Elite" for
 * "a fairlife shake" or "whole milk" for "greek yogurt" is not grounded and is dropped.
 */
export function isGrounded(fieldName: IdentityField, value: string, text: string, previousText = '') {
  const said = normalizeBrandText(`${text} ${previousText}`);
  const corrected = normalizeBrandText(correctFoodQuery(`${text} ${previousText}`) ?? '');
  const haystacks = [said, corrected].filter((haystack) => haystack.trim());
  const forms = new Set([value]);
  const synonyms = fieldName === 'size' ? sizeWords : fieldName === 'fatLevel' ? fatLevelWords : null;
  if (synonyms) {
    const key = normalizeBrandText(value).trim().replace(/\s+/g, '_');
    for (const word of synonyms[key] ?? []) forms.add(word);
  }
  return haystacks.some((haystack) => [...forms].some((form) => grounded(form, haystack)));
}

export type GroundingDrop = { itemId: string; field: IdentityField; value: string; reason: 'ungrounded' | 'locked' };

/**
 * Takes the AI's value for one identity field. A locked (deterministic) value always wins; an AI value
 * is kept only when it is grounded in the person's words (or the previous turn for a follow-up).
 */
export function groundIrField<T extends string>(
  fieldName: IdentityField,
  current: IrField<T>,
  llmValue: T | null | undefined,
  text: string,
  previousText = '',
): { field: IrField<T>; drop: Omit<GroundingDrop, 'itemId'> | null } {
  if (llmValue == null || String(llmValue).trim() === '') return { field: current, drop: null };
  if (current && current.source !== 'llm') {
    const disagrees = normalizeBrandText(String(current.value)) !== normalizeBrandText(String(llmValue));
    return { field: current, drop: disagrees ? { field: fieldName, value: String(llmValue), reason: 'locked' } : null };
  }
  if (!isGrounded(fieldName, String(llmValue), text, previousText)) {
    return { field: current, drop: { field: fieldName, value: String(llmValue), reason: 'ungrounded' } };
  }
  const fromContext = !isGrounded(fieldName, String(llmValue), text) && Boolean(previousText);
  return { field: field(llmValue, fromContext ? 'context' : 'llm'), drop: null };
}

export const irVocabulary = { sizeWords, fatLevelWords };
