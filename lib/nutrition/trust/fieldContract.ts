import type { MealIrItem } from '@/lib/nutrition/ir/mealIr';
import { brandConflict, checkIdentity, type IdentityVerdict } from '@/lib/nutrition/trust/identityGate';
import { normalizeBrandText } from '@/lib/nutrition/trust/brandLexicon';

/**
 * Field-by-field check of a candidate record against what the person said (the Meal IR).
 *
 * - match: the stated field is on the record.
 * - compatible: the record doesn't contradict it (a preparation synonym, or the record just doesn't say).
 * - conflict: the record says something else. The record can't be used for this item.
 * - unstated_added: the record adds an identity field the person never said (a kids size, whole milk,
 *   another brand, "Elite", dirty rice). It can't be Verified or Matched for this item.
 *
 * The overall verdict is the stricter of this and checkIdentity's.
 */
export type FieldVerdict = 'match' | 'compatible' | 'conflict' | 'unstated_added';
export type ContractField = 'brand' | 'product' | 'variant' | 'size' | 'preparation' | 'fatLevel' | 'nutrientLine';

export type CandidateRecord = {
  name: string;
  brand?: string | null;
  restaurant?: string | null;
  /** Protein per serving, used to confirm a protein line ("the 42 gram one"). */
  proteinG?: number | null;
};

export type FieldContractResult = {
  verdicts: Record<ContractField, FieldVerdict>;
  overall: IdentityVerdict;
  reason: string | null;
};

const words = (text: string) => ` ${normalizeBrandText(text).trim()} `;
const has = (haystack: string, phrase: string) => haystack.includes(` ${phrase} `);

const recordSizeWords: Array<{ size: string; phrases: string[] }> = [
  { size: 'kids', phrases: ['kids', 'kid', 'child', 'childrens', 'cub meal', 'cub', 'happy meal', 'junior', 'jr', 'toddler'] },
  { size: 'mini', phrases: ['minis', 'mini', 'fun size', 'bite size', 'bites', 'snack size'] },
  { size: 'small', phrases: ['small'] },
  { size: 'medium', phrases: ['medium', 'regular'] },
  { size: 'large', phrases: ['large'] },
  { size: 'extra_large', phrases: ['extra large', 'xl'] },
  { size: 'family', phrases: ['family size', 'family pack', 'party size', 'sharing size'] },
  { size: 'king', phrases: ['king size'] },
];

/** Sizes a record can't quietly add: the default size is fine, these aren't. */
const sizesNeverDefault = new Set(['kids', 'mini', 'family', 'king', 'extra_large', 'large', 'small']);
/** A stated size these records must carry: a regular record is not a mini. */
const sizesThatMustMatch = new Set(['kids', 'mini', 'family', 'king']);

const fatPhrases: Array<{ level: string; phrases: string[] }> = [
  { level: 'nonfat', phrases: ['nonfat', 'non fat', 'fat free', 'skim', '0 fat', '0 milkfat', '0 percent'] },
  { level: 'lowfat', phrases: ['lowfat', 'low fat', '1 milkfat', '1 percent', '1 milk'] },
  { level: 'reduced', phrases: ['reduced fat', '2 milkfat', '2 percent', '2 milk'] },
  { level: 'whole', phrases: ['whole milk', 'milk whole', 'full fat', 'whole fat', '4 milkfat'] },
];

const preparationGroups: string[][] = [
  ['fried', 'deep fried', 'pan fried', 'fried in', 'breaded', 'battered', 'crispy'],
  ['grilled', 'broiled', 'chargrilled', 'flame broiled'],
  ['baked', 'roasted', 'oven roasted'],
  ['boiled', 'steamed', 'poached'],
  ['raw', 'uncooked'],
  ['scrambled'],
  ['smoked'],
  ['air fried', 'air popped'],
];
/** Preparations that change the food enough that a record can't add them unasked. */
const addedPrepWords = ['fried', 'deep fried', 'breaded', 'battered', 'with added fat', 'made with oil', 'made with butter', 'dirty', 'smothered', 'candied', 'glazed', 'oil popped'];

const lineWords = ['elite', 'lite', 'light', 'zero', 'diet', 'max', 'plus', 'pro', 'ultra', 'keto', 'sugar free', 'no sugar added', 'unsweetened', 'double', 'triple', 'deluxe', 'supreme', 'extra crispy', 'spicy', 'protein'];

function recordSize(record: string) {
  for (const { size, phrases } of recordSizeWords) {
    if (phrases.some((phrase) => has(record, phrase))) return size;
  }
  return null;
}

function fatLevelOf(text: string) {
  const normalized = text.replace(/ (\d)(?= milk| milkfat| fat)/g, ' $1');
  for (const { level, phrases } of fatPhrases) {
    if (phrases.some((phrase) => has(normalized, phrase))) return level;
  }
  return null;
}

function prepGroup(prep: string) {
  return preparationGroups.findIndex((group) => group.some((entry) => prep === entry || prep.includes(entry)));
}

function checkSize(ir: MealIrItem, record: string, said: string): FieldVerdict {
  const onRecord = recordSize(record);
  const stated = ir.size?.value ?? null;
  if (stated) {
    if (onRecord === stated || (onRecord === 'medium' && stated === 'regular')) return 'match';
    if (onRecord && onRecord !== stated) return 'conflict';
    return sizesThatMustMatch.has(stated) ? 'conflict' : 'compatible';
  }
  if (onRecord && sizesNeverDefault.has(onRecord)) {
    // The person's own words can carry the size word without a size field ("happy meal", "minis").
    return recordSizeWords.find((entry) => entry.size === onRecord)!.phrases.some((phrase) => has(said, phrase)) ? 'match' : 'unstated_added';
  }
  return 'compatible';
}

function checkFatLevel(ir: MealIrItem, record: string, said: string): FieldVerdict {
  const onRecord = fatLevelOf(record);
  const stated = ir.fatLevel?.value ?? fatLevelOf(said);
  if (stated) {
    if (onRecord === stated) return 'match';
    return onRecord ? 'conflict' : 'compatible';
  }
  return onRecord ? 'unstated_added' : 'compatible';
}

function checkPreparation(ir: MealIrItem, record: string, said: string): FieldVerdict {
  const stated = ir.preparation?.value ?? null;
  const recordPreps = preparationGroups.flat().filter((prep) => has(record, prep));
  if (stated) {
    if (has(record, stated)) return 'match';
    const group = prepGroup(stated);
    if (recordPreps.some((prep) => prepGroup(prep) === group)) return 'compatible';
    if (recordPreps.some((prep) => prepGroup(prep) !== group)) return 'conflict';
    return 'compatible';
  }
  const added = addedPrepWords.find((prep) => has(record, prep) && !has(said, prep));
  return added ? 'unstated_added' : 'compatible';
}

function checkVariant(ir: MealIrItem, record: string, said: string): FieldVerdict {
  const stated = ir.variant?.value ? words(ir.variant.value).trim() : null;
  if (stated) return has(record, stated) ? 'match' : 'conflict';
  const added = lineWords.find((word) => has(record, word) && !has(said, word));
  return added ? 'unstated_added' : 'compatible';
}

function checkProduct(ir: MealIrItem, record: string): FieldVerdict {
  const stated = ir.product?.value ? words(ir.product.value).trim() : null;
  if (!stated) return 'compatible';
  return has(record, stated) ? 'match' : 'conflict';
}

function checkNutrientLine(ir: MealIrItem, record: string, candidate: CandidateRecord, said: string): FieldVerdict {
  const recordLine = record.match(/ (\d{2}) ?g(?:rams?)? (?:protein|of protein)? ?/);
  const recordGrams = recordLine ? Number(recordLine[1]) : null;
  const stated = ir.nutrientLine?.value.grams ?? null;
  if (stated) {
    if (recordGrams === stated) return 'match';
    if (typeof candidate.proteinG === 'number' && Math.abs(candidate.proteinG - stated) <= 1) return 'match';
    return 'conflict';
  }
  if (recordGrams && / protein /.test(record) && !said.includes(` ${recordGrams} `)) return 'unstated_added';
  return 'compatible';
}

function checkBrand(ir: MealIrItem, candidate: CandidateRecord): FieldVerdict {
  const recordBrandText = [candidate.brand, candidate.restaurant].filter(Boolean).join(' ').trim();
  if (ir.brand?.value) {
    const result = brandConflict(ir.text, { name: candidate.name, brand: candidate.brand, restaurant: candidate.restaurant });
    if (result.kind === 'match') return 'match';
    if (result.kind === 'different') return 'conflict';
    if (result.kind === 'generic') return 'compatible';
    // The lexicon doesn't know this brand: compare the words directly.
    return has(words(`${recordBrandText} ${candidate.name}`), words(ir.brand.value).trim()) ? 'match' : recordBrandText ? 'conflict' : 'compatible';
  }
  // A generic food the person didn't brand: a company's product is an added brand.
  return recordBrandText && !/^(?:usda|generic|fndds|sr legacy)$/i.test(recordBrandText) ? 'unstated_added' : 'compatible';
}

const reasons: Record<ContractField, (ir: MealIrItem, verdict: FieldVerdict) => string> = {
  brand: (_ir, verdict) => (verdict === 'conflict' ? 'That record is a different brand.' : "That record is one company's product. Say the brand for an exact match."),
  product: () => "That record is a different product than the one you named.",
  variant: (_ir, verdict) => (verdict === 'conflict' ? "That record isn't the version you named." : 'That record is a specific version. Say which one for an exact match.'),
  size: (ir, verdict) => (verdict === 'conflict' ? `That record isn't the ${ir.size?.value?.replace('_', ' ') ?? 'size you said'} size.` : 'That record is a specific size. Say the size for an exact match.'),
  preparation: (_ir, verdict) => (verdict === 'conflict' ? "That record is cooked a different way." : 'That record adds a preparation you didn\'t say.'),
  fatLevel: (_ir, verdict) => (verdict === 'conflict' ? "That record is a different fat level." : 'That record is a specific fat level. Say whole milk, low fat or nonfat for an exact match.'),
  nutrientLine: (_ir, verdict) => (verdict === 'conflict' ? "That record isn't the protein version you named." : 'That record is a high-protein version you didn\'t name.'),
};

const order: ContractField[] = ['brand', 'product', 'variant', 'size', 'nutrientLine', 'fatLevel', 'preparation'];
const verdictRank: Record<IdentityVerdict, number> = { exact: 0, compatible: 1, conflict: 2 };

export function checkFields(ir: MealIrItem, candidate: CandidateRecord, options: { withIdentity?: boolean } = {}): FieldContractResult {
  const record = words([candidate.brand, candidate.restaurant, candidate.name].filter(Boolean).join(' '));
  const said = words(ir.text);
  const verdicts: Record<ContractField, FieldVerdict> = {
    brand: checkBrand(ir, candidate),
    product: checkProduct(ir, record),
    variant: checkVariant(ir, record, said),
    size: checkSize(ir, record, said),
    preparation: checkPreparation(ir, record, said),
    fatLevel: checkFatLevel(ir, record, said),
    nutrientLine: checkNutrientLine(ir, record, candidate, said),
  };
  // "the 42 gram fairlife": the protein line names the product, so its line word ("Elite") isn't added.
  if (verdicts.nutrientLine === 'match' && verdicts.variant === 'unstated_added') verdicts.variant = 'compatible';
  const conflictField = order.find((name) => verdicts[name] === 'conflict');
  const addedField = order.find((name) => verdicts[name] === 'unstated_added');
  let overall: IdentityVerdict = conflictField ? 'conflict' : addedField ? 'compatible' : 'exact';
  if (options.withIdentity !== false) {
    const identity = checkIdentity({ query: ir.text, recordName: candidate.name, recordBrand: candidate.brand, recordRestaurant: candidate.restaurant });
    if (verdictRank[identity.verdict] > verdictRank[overall]) overall = identity.verdict;
  }
  const field = conflictField ?? addedField ?? null;
  return { verdicts, overall, reason: field ? reasons[field](ir, verdicts[field]) : null };
}
