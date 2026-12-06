import type { ParsedFoodItem } from '@/lib/ai/types';
import { rungOf } from '@/lib/nutrition/trust/sourceLadder';
import { deterministicParse } from '@/lib/nutrition/ir/deterministicParse';

/**
 * Category reference ranges: what a plainly named food can possibly weigh in at. Curated databases
 * (Nutrola, MyNetDiary, Cronometer) flag any entry whose numbers fall outside the expected range for
 * its food category before a person sees it. This is the same idea as an exit check: a record for
 * "butter" at 50 kcal per 100 g, "coffee" at 400 (coffee cake), or a slice of bread at 5 kcal is a
 * wrong food or a wrong unit, so it is never shown as Verified or Matched.
 *
 * Ranges are wide on purpose (USDA SR Legacy / FNDDS spread across preparations, light versions and
 * brands, plus margin). They catch wrong foods and unit blow-ups, not small database differences.
 * Only plain names are classified ("steamed broccoli", not "broccoli cheddar soup"), so a mixed
 * dish is never judged by one of its ingredients.
 */

type DensityRange = { id: string; name: RegExp; per100: [number, number]; /** Range is for the cooked food; raw or dry is 3x denser. */ cookedOnly?: boolean; /** More than this in one sitting is not a real portion. */ maxGrams?: number };
type UnitRange = { id: string; name: RegExp; unit: RegExp; perUnit: [number, number] };

// Words that describe a plain food without changing what it is. "Iced" and "hot" are left out on
// purpose: iced tea and iced coffee are often sweetened.
const plain = String.raw`(?:(?:raw|fresh|steamed|boiled|cooked|plain|organic|chopped|sliced|diced|baby|large|medium|small|whole|frozen|grilled|baked|roasted|unsweetened|regular|a|an|some|of|cup|cups|bowl|serving)\s+)*`;
// USDA survey names end in NFS ("Butter, NFS"): not specified, still the plain food.
const anchored = (body: string) => new RegExp(`^${plain}(?:${body})s?(?: nfs| ns as to [a-z ]+)?$`, 'i');

/** kcal per 100 g (or 100 ml for drinks). */
export const densityRanges: DensityRange[] = [
  { id: 'oil', name: anchored(String.raw`(?:extra virgin )?olive oil|vegetable oil|canola oil|coconut oil|avocado oil|sesame oil|cooking oil|oil`), per100: [780, 910], maxGrams: 100 },
  { id: 'butter', name: anchored(String.raw`(?:salted |unsalted )?butter`), per100: [600, 780], maxGrams: 150 },
  { id: 'ghee', name: anchored('ghee'), per100: [800, 910], maxGrams: 100 },
  { id: 'nut_butter', name: anchored(String.raw`(?:creamy |crunchy |natural )?(?:peanut|almond|cashew) butter`), per100: [480, 700], maxGrams: 250 },
  { id: 'nuts', name: anchored(String.raw`(?:salted |unsalted |dry roasted )?(?:almond|cashew|walnut|pecan|pistachio|peanut|macadamia|mixed nut)`), per100: [480, 760] },
  { id: 'sugar', name: anchored(String.raw`(?:white |brown |granulated )?sugar`), per100: [350, 410], maxGrams: 200 },
  { id: 'honey', name: anchored('honey'), per100: [270, 340], maxGrams: 200 },
  { id: 'leafy_veg', name: anchored(String.raw`spinach|lettuce|romaine|kale|arugula|mixed greens|spring mix|cucumber|celery|zucchini|cauliflower|asparagus|green bean|broccoli|cabbage|mushroom|tomato|bell pepper|radish`), per100: [5, 60] },
  { id: 'fruit', name: anchored(String.raw`apple|banana|orange|strawberr(?:y|ie)|blueberr(?:y|ie)|raspberr(?:y|ie)|grape|watermelon|cantaloupe|pineapple|peach|pear|mango|kiwi|clementine|mandarin`), per100: [15, 110] },
  { id: 'black_coffee', name: anchored(String.raw`(?:black )?coffee|americano|cold brew|espresso|drip coffee`), per100: [0, 15] },
  { id: 'plain_tea', name: anchored(String.raw`(?:green |black |herbal )?tea`), per100: [0, 10] },
  { id: 'water', name: anchored(String.raw`(?:sparkling |mineral )?water|seltzer|la croix`), per100: [0, 5] },
  { id: 'diet_soda', name: anchored(String.raw`diet coke|coke zero|diet pepsi|pepsi zero|sprite zero|diet soda|zero sugar soda`), per100: [0, 5] },
  { id: 'soda', name: anchored(String.raw`coke|coca cola|pepsi|sprite|dr pepper|mountain dew|root beer|ginger ale|soda`), per100: [25, 60] },
  { id: 'milk', name: anchored(String.raw`(?:whole |2% |1% |skim |nonfat |fat free |low fat |reduced fat )?milk`), per100: [25, 75] },
  { id: 'plant_milk', name: anchored(String.raw`(?:oat|almond|soy|coconut|cashew) milk`), per100: [8, 80] },
  { id: 'rice', name: anchored(String.raw`(?:white |brown |jasmine |basmati )?rice`), per100: [90, 200], cookedOnly: true },
  { id: 'pasta', name: anchored(String.raw`pasta|spaghetti|penne|macaroni|linguine|fettuccine`), per100: [100, 200], cookedOnly: true },
  { id: 'chicken_breast', name: anchored(String.raw`(?:skinless )?chicken breast`), per100: [95, 260] },
  { id: 'egg', name: anchored(String.raw`(?:hard boiled |scrambled |fried |poached )?egg`), per100: [120, 230] },
  { id: 'egg_white', name: anchored(String.raw`(?:liquid )?egg white`), per100: [40, 65] },
  { id: 'bread', name: anchored(String.raw`(?:white |wheat |whole wheat |sourdough |multigrain )?(?:bread|toast)`), per100: [200, 340] },
  { id: 'greek_yogurt', name: anchored(String.raw`(?:nonfat |plain |low fat |2% |whole milk )?greek yogurt`), per100: [45, 150] },
  { id: 'potato', name: anchored(String.raw`(?:baked |boiled |russet |red )?potato|sweet potato`), per100: [60, 130] },
];

const countUnit = /^(?:|each|whole|piece|pieces|large|medium|small|egg|eggs|banana|bananas|apple|apples|orange|oranges|slice|slices|bagel|bagels)$/i;

/** kcal per one counted unit, for the foods people count. */
export const unitRanges: UnitRange[] = [
  { id: 'egg', name: anchored(String.raw`(?:hard boiled |scrambled |fried |poached )?egg`), unit: countUnit, perUnit: [50, 130] },
  { id: 'banana', name: anchored('banana'), unit: countUnit, perUnit: [60, 160] },
  { id: 'apple', name: anchored('apple'), unit: countUnit, perUnit: [45, 150] },
  { id: 'orange', name: anchored('orange'), unit: countUnit, perUnit: [35, 110] },
  { id: 'bread', name: anchored(String.raw`(?:white |wheat |whole wheat |sourdough |multigrain )?(?:bread|toast)`), unit: /^slices?$/i, perUnit: [40, 220] },
  { id: 'bagel', name: anchored(String.raw`(?:plain |everything |sesame )?bagel`), unit: countUnit, perUnit: [150, 450] },
];

/**
 * Grams in one stated cup of a food whose weight per cup is well known (USDA portion weights, with
 * margin). "1 1/2 cups of oatmeal" logged as 234 g is one cup, so the calories are a third short.
 * `record` must name the cooked or liquid form, so a dry-oats record (80 g a cup) is never judged.
 */
type CupRange = { id: string; said: RegExp; record: RegExp; gramsPerCup: [number, number] };
const cupRanges: CupRange[] = [
  { id: 'oatmeal_cooked', said: /\b(?:oatmeal|porridge|grits|cream of wheat)\b/, record: /^(?:oatmeal|cereals?,? (?:oats|quaker|cream of wheat)|grits|porridge)\b(?!.*\b(?:dry|raw|uncooked|instant,? (?:dry|packet)|bar|cookie)\b)(?=.*\b(?:cooked|made with|prepared)\b|$)/, gramsPerCup: [200, 265] },
  { id: 'rice_cooked', said: /\brice\b(?!\s*(?:cakes?|crackers?|krispies|milk|noodles?))/, record: /^rice\b(?!.*\b(?:raw|dry|uncooked|flour|cakes?|crackers?|puffed|noodles?|milk)\b).*\bcooked\b/, gramsPerCup: [135, 215] },
  { id: 'pasta_cooked', said: /\b(?:pasta|spaghetti|penne|macaroni|noodles)\b/, record: /^(?:pasta|spaghetti|macaroni|noodles)\b(?!.*\b(?:dry|raw|uncooked|salad|cheese|sauce)\b).*\bcooked\b/, gramsPerCup: [95, 180] },
  { id: 'milk', said: /\bmilk\b/, record: /^milk\b(?!.*\b(?:dry|powder|condensed|evaporated|shake|chocolate)\b)/, gramsPerCup: [225, 260] },
];

/** Cups the person said for this item, read from their own words for it (never the model's). */
function statedCups(item: RangeItem): { cups: number; text: string } | null {
  for (const text of [item.userTextSpan, item.original_user_text]) {
    if (!text) continue;
    const parsed = deterministicParse(text);
    if (parsed.length !== 1) continue;
    const amount = parsed[0]!.amount?.value;
    if (amount && /^cups?$/i.test(amount.unit) && amount.qty > 0) return { cups: amount.qty, text };
  }
  return null;
}

function cupMiss(item: RangeItem, grams: number | null): ReferenceMiss | null {
  if (!grams) return null;
  const stated = statedCups(item);
  if (!stated) return null;
  const record = clean(item.food_name);
  const said = clean(stated.text);
  const range = cupRanges.find((entry) => entry.record.test(record) && entry.said.test(said));
  if (!range) return null;
  const perCup = grams / stated.cups;
  const [low, high] = range.gramsPerCup;
  return perCup < low || perCup > high ? { id: range.id, kind: 'amount', value: Math.round(perCup), range: range.gramsPerCup } : null;
}

/**
 * One standard piece of a candy bar sold in one main size (package labels). "york peppermint
 * pattie" with no size word is the 1.4 oz pattie, so a 69 kcal mini record can't be trusted for it.
 */
type PieceRange = { id: string; said: RegExp; perPiece: [number, number] };
const pieceRanges: PieceRange[] = [
  { id: 'york_pattie', said: /\bpepp?ermint patt(?:ie|y)\b/, perPiece: [130, 180] },
  { id: 'snickers_bar', said: /\bsnickers(?: bar)?$/, perPiece: [215, 290] },
  { id: 'kitkat_bar', said: /\bkit ?kat(?: bar)?$/, perPiece: [190, 240] },
  { id: 'twix_bar', said: /\btwix(?: bar)?$/, perPiece: [220, 300] },
  { id: 'milky_way_bar', said: /\bmilky way(?: bar)?$/, perPiece: [220, 290] },
];
const pieceSizeWords = /\b(?:mini|minis|miniature|snack|fun|bite|bites|small|king|share|sharing|big|giant|large|2 ?pack|bag|oz|ounce|ounces|g|grams?|half|piece|pieces|square|squares|finger)\b/;

function pieceMiss(item: RangeItem): ReferenceMiss | null {
  // A record that names its own size ("Snickers, fun size") says what it is.
  if (pieceSizeWords.test(clean(item.food_name))) return null;
  // Only demotes, so the looked-up query (matched_query) may stand in for the person's words.
  for (const text of [item.userTextSpan, item.original_user_text, item.matched_query]) {
    const said = clean(text).replace(/^(?:a|an|one|1)\s+/, '');
    if (!said || pieceSizeWords.test(said) || /\d/.test(said)) continue;
    const range = pieceRanges.find((entry) => entry.said.test(said));
    if (!range) continue;
    const calories = Number(item.calories) || 0;
    const [low, high] = range.perPiece;
    return calories < low * 0.85 || calories > high * 1.15 ? { id: range.id, kind: 'amount', value: Math.round(calories), range: range.perPiece } : null;
  }
  return null;
}

/**
 * Meat and fish are weighed or counted, not poured: "1 cup" of salmon is a survey portion (flaked,
 * in a dish) that nobody said. When the person never said cups, a cup amount is the model's guess.
 */
const pieceMeat = /^(?:fish|salmon|tuna steak|cod|tilapia|halibut|trout|chicken(?:,)? (?:breast|thigh|drumstick|wing|leg)|beef(?:,)? (?:steak|sirloin|ribeye|tenderloin)|steak|pork chop|pork(?:,)? (?:chop|loin|tenderloin)|lamb chop|turkey breast)\b/;
function cupMeatMiss(item: RangeItem, personSaid?: string | null): ReferenceMiss | null {
  if (!/^cups?$/.test(clean(item.unit)) || !pieceMeat.test(clean(item.food_name))) return null;
  // The person's own words win: a model-rebuilt span ("1 cup baked salmon") can't vouch for a cup.
  const said = (personSaid ? [personSaid] : [item.userTextSpan, item.original_user_text]).map(clean).filter(Boolean);
  if (said.some((text) => /\bcups?\b|\bc\b/.test(text))) return null;
  // Flaked fish or diced chicken in a salad really is measured in cups.
  if (said.some((text) => /\b(?:flaked|diced|shredded|chopped|cubed|pulled|salad)\b/.test(text))) return null;
  return { id: 'meat_in_cups', kind: 'unit', value: Number(item.quantity) || 0, range: [0, 0] };
}

export const referenceReason = "These numbers don't look right for this food. Check them before saving.";

type RangeItem = Partial<Pick<ParsedFoodItem,
  'food_name' | 'original_user_text' | 'quantity' | 'unit' | 'matched_query' | 'userTextSpan' | 'normalizedGrams' | 'nutrition_basis'
  | 'source_type' | 'match_type' | 'provider_used' | 'source_name'>>
  & Pick<ParsedFoodItem, 'calories'>;

function clean(text: string | null | undefined) {
  return (text ?? '').toLowerCase().replace(/[^a-z0-9%\s]/g, ' ').replace(/\s+/g, ' ').trim();
}

/** Names that describe this item: the record's name and the words it was matched for. */
function namesOf(item: RangeItem) {
  return [item.food_name, item.matched_query, item.userTextSpan]
    .map(clean)
    .filter((name, index, all) => name && all.indexOf(name) === index)
    // Drop a leading count ("2 eggs" -> "eggs") so the plain-name anchors still match.
    .map((name) => name.replace(/^\d+(?:\.\d+)?\s+/, ''));
}

const spoonGrams: Record<string, number> = { tbsp: 15, tablespoon: 15, tablespoons: 15, tbsps: 15, tsp: 5, teaspoon: 5, teaspoons: 5, tsps: 5, cup: 240, cups: 240 };

/** Grams from a spoon or cup count, for the amount limit only (densities vary too much to judge by). */
function measuredGrams(item: RangeItem) {
  const perUnit = spoonGrams[clean(item.unit)];
  const quantity = Number(item.quantity ?? 0);
  return perUnit && quantity > 0 ? perUnit * quantity : null;
}

function gramsOf(item: RangeItem) {
  const grams = Number(item.normalizedGrams ?? 0);
  if (grams > 0) return grams;
  const basis = item.nutrition_basis;
  if (basis?.provider_weight_grams && basis.scale_factor > 0) return basis.provider_weight_grams * basis.scale_factor;
  const quantity = Number(item.quantity ?? 0);
  if (quantity > 0 && /^(?:g|grams?)$/.test(clean(item.unit))) return quantity;
  return null;
}

export type ReferenceMiss = { id: string; kind: 'density' | 'unit' | 'amount'; value: number; range: [number, number] };

/**
 * Returns the first category whose range the item falls outside, or null when every matching
 * category agrees (or none matches). Tiny amounts (under 15 g, under 5 kcal) are skipped: rounding
 * dominates there.
 */
export function referenceRangeMiss(item: RangeItem, said?: string | null): ReferenceMiss | null {
  const names = namesOf(item);
  if (!names.length) return null;
  const calories = Number(item.calories) || 0;
  const grams = gramsOf(item);
  const amountGrams = grams ?? measuredGrams(item);
  const cups = cupMiss(item, grams) ?? pieceMiss(item) ?? cupMeatMiss(item, said);
  if (cups) return cups;
  if (amountGrams) {
    for (const range of densityRanges) {
      if (range.maxGrams && amountGrams > range.maxGrams && names.some((name) => range.name.test(name))) {
        return { id: range.id, kind: 'amount', value: Math.round(amountGrams), range: [0, range.maxGrams] };
      }
    }
  }
  // 300 g of olive oil or 600 g of butter, eaten on its own, is a typo or a joke (checked above).
  if (grams && grams >= 15) {
    const per100 = (calories / grams) * 100;
    const rawForm = names.some((name) => /\b(?:raw|dry|dried|uncooked)\b/.test(name));
    for (const range of densityRanges) {
      if (!names.some((name) => range.name.test(name))) continue;
      if (range.cookedOnly && rawForm) continue;
      // Near-zero drinks: 100 g of black coffee rounds to 0-2 kcal; only flag clearly caloric ones.
      const [low, high] = range.per100;
      if (per100 < low * 0.9 - 1 || per100 > high * 1.1 + 1) return { id: range.id, kind: 'density', value: Math.round(per100), range: range.per100 };
    }
  }
  const quantity = Number(item.quantity ?? 0);
  const unit = clean(item.unit);
  if (quantity >= 0.5 && quantity <= 24 && calories >= 0) {
    for (const range of unitRanges) {
      if (!range.unit.test(unit) || !names.some((name) => range.name.test(name))) continue;
      const perUnit = calories / quantity;
      const [low, high] = range.perUnit;
      if (perUnit < low * 0.9 || perUnit > high * 1.1) return { id: range.id, kind: 'unit', value: Math.round(perUnit), range: range.perUnit };
    }
  }
  return null;
}

/**
 * Numbers the person entered or confirmed themselves (custom foods, learned corrections, a scanned
 * label) keep their label; everything else from a database is checked.
 */
export function isReferenceChecked(item: RangeItem) {
  const rung = rungOf({
    source_type: item.source_type ?? null,
    match_type: item.match_type ?? null,
    provider_used: item.provider_used ?? null,
    source_name: item.source_name ?? null,
    confidence_label: null,
  });
  return rung !== 'user_correction' && !/nutrition-label|nutrition label/.test(`${item.provider_used ?? ''} ${item.source_name ?? ''}`.toLowerCase());
}
