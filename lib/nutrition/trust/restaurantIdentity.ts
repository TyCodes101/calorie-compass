import catalogData from '@/data/nutrition-catalog.json';
import { brandLexicon, normalizeBrandText } from '@/lib/nutrition/trust/brandLexicon';

/**
 * Exit check for chain items: a restaurant record is only trusted when the person named that item.
 * "mcdonalds quarter pounder with cheese" must not leave as a Verified McDonald's Cheeseburger, and
 * "2 mcdonalds hash browns" must not leave as a McDouble. Also catches a stated piece count that the
 * record's size disagrees with ("6 count nuggets" logged as the 10 piece).
 *
 * Only the record's own item words count: chain names are removed first, and weak words that many
 * menu items share (chicken, cheese, spicy...) can't carry the match alone.
 */

const brandPhrases = [...new Set(brandLexicon.flatMap((entry) => [entry.canonical, ...entry.aliases]))]
  .map((phrase) => normalizeBrandText(phrase).trim())
  .filter(Boolean)
  .sort((a, b) => b.length - a.length);
const restaurantPhrases = [...new Set(brandLexicon.filter((entry) => entry.kind === 'restaurant').flatMap((entry) => [entry.canonical, ...entry.aliases]))]
  .map((phrase) => normalizeBrandText(phrase).trim())
  .filter(Boolean)
  .sort((a, b) => b.length - a.length);

const fillerWords = new Set([
  'with', 'and', 'the', 'a', 'an', 'of', 'no', 'w', 'in', 'on', 'or', 'oz', 'fl', 'g', 'piece', 'pieces', 'pc', 'pcs', 'count', 'ct',
  'order', 'small', 'medium', 'large', 'regular', 'kids', 'kid', 'meal', 'combo', 'size', 'tall', 'grande', 'venti', 'trenta',
  'snack', 'value', 'item', 'menu', 'restaurant', 's', 'inch', 'footlong',
]);
const weakWords = new Set([
  'chicken', 'beef', 'pork', 'turkey', 'fish', 'cheese', 'bacon', 'egg', 'eggs', 'sauce', 'spicy', 'grilled', 'crispy', 'classic',
  'original', 'double', 'triple', 'single', 'deluxe', 'plain', 'fried', 'sweet', 'hot', 'mini', 'iced', 'cold', 'big', 'little',
  'jr', 'junior', 'sandwich', 'burger', 'premium', 'signature', 'homestyle', 'style', 'fresh', 'famous',
]);

const genericWords = new Set(['fries', 'fry', 'drink', 'soft', 'soda', 'nuggets', 'nugget', 'shake', 'coffee', 'salad', 'wrap']);

const numberWords: Record<string, number> = {
  one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10, eleven: 11, twelve: 12,
  fifteen: 15, sixteen: 16, twenty: 20, thirty: 30, forty: 40, fifty: 50,
};
const countNouns = '(?:pieces?|pcs?|count|ct|nuggets?|mcnuggets?|wings?|strips?|tenders?|fingers?|bites?)';

/** Catalog aliases by id and by name: "coke" names McDonald's Soft Drink, "bmt" names the Italian B.M.T. */
const catalogAliases = new Map<string, string[]>();
for (const food of (catalogData as { foods: Array<{ id: string; canonicalName: string; aliases?: string[] }> }).foods) {
  // A brand-less generic alias ("chicken sandwich", "fries", "drink") can't vouch for one chain's item.
  const aliases = [food.canonicalName, ...(food.aliases ?? [])].map((alias) => normalizeBrandText(alias).trim())
    .filter((alias) => {
      if (alias.length < 3) return false;
      const rest = stripBrands(` ${alias} `, restaurantPhrases).trim();
      // "mcdonalds chicken sandwich" names the chain, so it vouches; bare "chicken sandwich" doesn't.
      if (rest !== alias && rest) return true;
      return rest.split(' ').some((word) => word.length >= 2 && !fillerWords.has(word) && !weakWords.has(word) && !genericWords.has(word));
    });
  catalogAliases.set(`id:${food.id}`, aliases);
  catalogAliases.set(`name:${normalizeBrandText(food.canonicalName).trim()}`, aliases);
}

/** Every phrase of the restaurant a phrase belongs to: "mcd" and "mcdonalds" are one chain. */
const restaurantFamilies = brandLexicon.filter((entry) => entry.kind === 'restaurant')
  .map((entry) => [entry.canonical, ...entry.aliases].map((phrase) => normalizeBrandText(phrase).trim()).filter(Boolean));

function chainNamedIn(alias: string, saidNormalized: string) {
  const family = restaurantFamilies.find((phrases) => phrases.some((phrase) => alias.includes(` ${phrase} `)));
  return Boolean(family?.some((phrase) => saidNormalized.includes(` ${phrase} `)));
}

function aliasNamed(recordName: string, catalogId: string | null | undefined, saidNormalized: string) {
  const aliases = (catalogId ? catalogAliases.get(`id:${catalogId}`) : undefined) ?? catalogAliases.get(`name:${normalizeBrandText(recordName).trim()}`);
  if (!aliases) return false;
  if (aliases.some((alias) => saidNormalized.includes(` ${alias} `))) return true;
  // "chicken sandwich from mcdonalds" or "mcd chicken sandwich" names "mcdonalds chicken sandwich": the
  // chain (any of its spellings) and the item words, in any order.
  const saidItem = ` ${stripBrands(saidNormalized, restaurantPhrases).trim()} `;
  return aliases.some((alias) => {
    const padded = ` ${alias} `;
    const item = stripBrands(padded, restaurantPhrases).trim();
    return item !== alias.trim() && item.length >= 3 && saidItem.includes(` ${item} `) && chainNamedIn(padded, saidNormalized);
  });
}

function stripBrands(normalized: string, phrases = brandPhrases) {
  let text = normalized;
  for (const phrase of phrases) text = text.split(` ${phrase} `).join(' ');
  return text;
}

const singular = (word: string) => (word.length > 4 && word.endsWith('es') && /(?:ches|shes|sses|xes)$/.test(word) ? word.slice(0, -2)
  : word.length > 3 && word.endsWith('s') && !word.endsWith('ss') ? word.slice(0, -1) : word);

/** Word forms that count as naming it: plural, and McNugget as nugget. */
function forms(word: string) {
  const base = singular(word);
  const out = new Set([word, base]);
  // McNugget is named by "nugget", but McChicken is not named by "chicken" (every chain has one).
  if (/^mc[a-z]{4,}/.test(base) && !weakWords.has(base.slice(2))) out.add(base.slice(2));
  return [...out].filter((form) => form.length >= 3);
}

function itemWords(recordName: string) {
  // The item is what comes before "with", a comma or a bracket: "Quarter Pounder with Cheese" is a Quarter Pounder.
  const lead = recordName.split(/\s+with\s+|[,(]/i)[0] ?? recordName;
  const words = (text: string) => stripBrands(normalizeBrandText(text)).trim().split(' ')
    .filter((word) => word && !/^\d+$/.test(word) && !fillerWords.has(word));
  return { all: words(recordName), lead: words(lead) };
}

function namedInSaid(word: string, saidCompact: string, saidWords: string[]) {
  if (forms(word).some((form) => saidCompact.includes(form))) return true;
  // A compound head named by its last part: "burger" for a hamburger, "wrap" for a crunchwrap is not enough (5+ letters).
  return saidWords.some((said) => said.length >= 5 && !weakWords.has(said) && word.length > said.length && singular(word).endsWith(singular(said)));
}

/** Menu shorthand people type. */
const shorthand: Array<[RegExp, string]> = [[/ qpcs? /g, ' quarter pounder with cheese '], [/ jbcs? /g, ' junior bacon cheeseburger '], [/ mcd?nuggs? /g, ' mcnuggets ']];

export function restaurantItemMiss(recordName: string, said: string, catalogId?: string | null): boolean {
  const saidNormalized = shorthand.reduce((text, [pattern, full]) => text.replace(pattern, full), normalizeBrandText(said));
  if (aliasNamed(recordName, catalogId, saidNormalized)) return false;
  const saidCompact = saidNormalized.replace(/\s+/g, '');
  const saidWords = stripBrands(saidNormalized).trim().split(' ').filter(Boolean);
  const { all, lead } = itemWords(recordName);
  if (!all.length) return false;
  const head = lead.at(-1);
  if (head && namedInSaid(head, saidCompact, saidWords)) return false;
  return !all.some((word) => !weakWords.has(word) && namedInSaid(word, saidCompact, saidWords));
}

function readCount(token: string) {
  return /^\d+$/.test(token) ? Number(token) : numberWords[token] ?? null;
}

/** A piece count in the record ("10 Piece") that the person contradicted ("6 count", "six nuggets"). */
export function countMiss(recordName: string, said: string): boolean {
  const record = normalizeBrandText(recordName);
  const recordCount = record.match(new RegExp(`\\b(\\d+)\\s*${countNouns}\\b`))?.[1];
  if (!recordCount) return false;
  const saidText = normalizeBrandText(said);
  const recordForms = new Set(itemWords(recordName).all.flatMap(forms));
  const namesRecord = (word: string) => forms(word).some((form) => recordForms.has(form));
  const foodNoun = /^(?:nuggets?|mcnuggets?|wings?|strips?|tenders?|fingers?|bites?)$/;
  // Each count belongs to the food it counts: "six wings" says nothing about the nuggets, and
  // "6 count mcdonalds nuggets" counts the nuggets (the food word follows a generic "count").
  const saidCounts = [...saidText.matchAll(new RegExp(`\\b(\\d+|${Object.keys(numberWords).join('|')})\\s+(?:([a-z]+)\\s+)?(${countNouns})\\b((?:\\s+[a-z]+){0,3})`, 'g'))]
    .filter((match) => {
      const noun = match[3]!;
      if (foodNoun.test(noun)) return namesRecord(noun);
      const nearby = [match[2], ...(match[4] ?? '').trim().split(/\s+/)].filter((word): word is string => Boolean(word));
      const counted = nearby.filter((word) => foodNoun.test(word));
      return !counted.length || counted.some(namesRecord);
    })
    .map((match) => readCount(match[1]!))
    .filter((value): value is number => value !== null);
  return saidCounts.length > 0 && !saidCounts.includes(Number(recordCount));
}

export const restaurantMissReason = "This doesn't look like the item you named. Pick the right one before saving.";
export const countMissReason = "The piece count doesn't match what you said. Check it before saving.";
