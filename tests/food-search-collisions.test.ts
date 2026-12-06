import { describe, expect, it } from 'vitest';

import { gateFoodSearchResults, hasImpossibleMacros, rankFoodSearchResultsByUserHistory, type FoodSearchResult } from '@/lib/food-search';

import { brandLexicon, normalizeBrandText, recordHasBrand } from '@/lib/nutrition/trust/brandLexicon';

it.each([
  ["chick fil a sauce", "Chick-fil-A Chicken Sandwich", "Chick-fil-A"],
  ["big mac sauce", "McDonald's Big Mac", "McDonald's"],
  ["ranch", "Ranch Chicken Salad", null],
  ["buffalo sauce", "Buffalo Wings", null],
  ["polynesian sauce", "Chick-fil-A Chicken Sandwich", "Chick-fil-A"],
  ["premier protein shake", "PREMIER WHITE MORSELS", "Nestlé"],
  ["premier protein bar", "PREMIER WHITE BAKING BAR", "Nestlé"],
  ["snickers bar", "Snickers Minis Chocolate Candy Bar", "Snickers"],
  ["reese's cup", "Reese's Minis Peanut Butter Cups", "Reese's"],
  ["reese's cup", "Reese's Big Cup", "Reese's"],
  ["kit kat", "Kit Kat King Size", "KitKat"],
])('excludes the conflicting food for %s even when a rewrite repeats it', (query, name, brand) => {
  expect(gateFoodSearchResults([query, name], [record(name, { brand })])).toEqual([]);
});

it('preserves the requested sauce and full-phrase nutrition brand', () => {
  const sauce = record("McDonald's Big Mac Sauce", { brand: "McDonald's" });
  const shake = record('Premier Protein Cafe Latte High Protein Shake', { brand: 'Premier Protein' });
  expect(gateFoodSearchResults(['big mac sauce'], [sauce])[0]?.needsReview).toBe(false);
  expect(gateFoodSearchResults(['premier protein cafe latte'], [shake])[0]?.needsReview).toBe(false);
});

it('withholds manufacturer-only cafe latte records when Premier Protein is requested', () => {
  const shake = record('Premier Nutrition Corporation CAFE LATTE HIGH PROTEIN SHAKE, CAFE LATTE', {
    brand: 'Premier Nutrition Corporation', servingUnit: 'shake', calories: 158,
  });
  const powder = record('Premier Nutrition Corporation CAFE LATTE 100% WHEY PROTEIN POWDER', {
    brand: 'Premier Nutrition Corporation',
  });
  expect(gateFoodSearchResults(['premier protein cafe latte', shake.name], [shake, powder])).toEqual([]);
});

it('returns plain Snickers for a plain bar request and preserves an explicitly requested variant', () => {
  const pumpkin = record('Mars Chocolate North America LLC SNICKERS, BAR, PUMPKIN', {
    brand: 'Mars Chocolate North America LLC', calories: 160,
  });
  const marathon = record('Nutrition bar (Snickers Marathon Protein Bar)', { calories: 332 });
  const plain = record('Candies, MARS SNACKFOOD US, SNICKERS Bar', { calories: 491, servingQuantity: 100, servingUnit: 'g' });
  expect(gateFoodSearchResults(['snickers bar', pumpkin.name], [pumpkin, marathon, plain])).toEqual([plain]);
  expect(gateFoodSearchResults(['snickers pumpkin bar'], [pumpkin])).toEqual([pumpkin]);
});

it('keeps Reese’s Pieces candy and excludes the cookie sold with the candy name', () => {
  const candy = record("The Hershey Company REESE'S, PIECES, PEANUT CANDY", { calories: 210, servingQuantity: 42, servingUnit: 'g' });
  const cookies = record("CSM Bakery Products REESE'S PIECES, REESE'S PIECES COOKIES", { calories: 190, servingQuantity: 43, servingUnit: 'g' });
  expect(gateFoodSearchResults(["reese's pieces"], [candy, cookies])).toEqual([candy]);
  expect(gateFoodSearchResults(["reese's pieces cookies"], [cookies])).toEqual([cookies]);
});

it('does not accept a multi-word brand from its first word alone', () => {
  for (const entry of brandLexicon) {
    const parts = normalizeBrandText(entry.canonical).trim().split(' ');
    if (parts.length < 2) continue;
    expect(recordHasBrand(entry, entry.canonical), entry.canonical).toBe(true);
    expect(recordHasBrand(entry, parts[0]!), entry.canonical).toBe(false);
  }
});
it.each([
  ['Honey Nut Cheerios Protein', 'Honey Nut Cheerios', 'Cheerios'],
  ['S&W Garbanzos Chick Peas', 'Organic Garbanzos Chick Peas', 'S&W'],
])('requires review for a different packaged variant of %s', (query, name, brand) => {
  const results = gateFoodSearchResults([query, name], [record(name, { brand })]);
  expect(results.every((result) => result.needsReview || result.estimated)).toBe(true);
});

it('ranks the exact product name above a longer brand and name overlap', () => {
  const query = 'Pure Pantry Roasted Tomato Sauce';
  const exact = record(query, { brand: 'Pure Pantry' });
  const different = record('Pure Pantry Roasted Tomato Sauce with Garlic', { brand: 'Pure Pantry' });
  const [top] = rankFoodSearchResultsByUserHistory({
    query,
    results: [different, exact],
    favoriteMeals: [],
    recentMeals: [],
  });
  expect(top?.id).toBe(exact.id);
});

it.each([
  ['Cinnabon classic roll', 'Roll, sweet, cinnamon bun, frosted', null],
  ['spagetti', 'TOFU SHIRATAKI SPAGETTI', 'House Foods America Corporation'],
  ['mike', "MIKE'S POPCORN, CHEESE POPCORN", "Mike's Popcorn, LLC"],
  ['mike', "IRON MIKE'S HORSERADISH MUSTARD", 'Reed Legal Group, PLLC'],
  ['caesar salad', 'Chicken or turkey caesar garden salad, no dressing', null],
  ['caesar salad', 'Salad dressing, caesar dressing, regular', null],
  ['one bar birthday cake', 'BIRTHDAY CAKE BAR, BIRTHDAY CAKE', 'Rexall Sundown, Inc.'],
])('withholds confidence from the unrelated result for %s', (query, name, brand) => {
  const results = gateFoodSearchResults([query], [record(name, { brand })]);
  expect(results.every((result) => result.needsReview || result.estimated)).toBe(true);
});

// Wrong records production Food Search showed as verified matches in the Dec 2026 adversarial sweep
// (tests/fixtures/adversarial-food-queries.mjs). Each must never be shown for that query.
function record(name: string, overrides: Partial<FoodSearchResult> = {}): FoodSearchResult {
  return {
    id: `fixture:${name}`,
    name,
    brand: null,
    restaurant: null,
    sourceLabel: 'USDA verified',
    sourceType: 'GENERIC_REFERENCE',
    sourceName: 'USDA',
    providerId: 'usda-fdc',
    servingQuantity: 1,
    servingUnit: 'serving',
    calories: 200,
    protein: 5,
    carbs: 30,
    fat: 7,
    barcode: null,
    mealType: 'snack',
    confidenceScore: 0.9,
    estimated: false,
    needsReview: false,
    reason: null,
    sourceReusableMealId: null,
    items: [],
    ...overrides,
  };
}

const wrongMatches: Array<[string, FoodSearchResult]> = [
  ['mike and ikes', record("Jersey Mike's Turkey Sub Regular", { brand: "Jersey Mike's", restaurant: "Jersey Mike's", sourceLabel: 'Restaurant verified' })],
  ['mike', record("Jersey Mike's Turkey Sub Regular", { brand: "Jersey Mike's", restaurant: "Jersey Mike's", sourceLabel: 'Restaurant verified' })],
  ['cracker jack', record('Goldfish Crackers', { brand: 'Goldfish', sourceLabel: 'Brand verified' })],
  ['animal crackers', record('Goldfish Crackers', { brand: 'Goldfish', sourceLabel: 'Brand verified' })],
  ['cracker barrel pancakes', record('Goldfish Crackers', { brand: 'Goldfish', sourceLabel: 'Brand verified' })],
  ['white claw', record('Bread, white')],
  ['mikes hard lemonade', record('Breadsticks, hard, NFS')],
  ['kind bar', record('Nutrition bar or meal replacement bar, NFS')],
  ['heath bar', record('Nutrition bar or meal replacement bar, NFS')],
  ['pay day bar', record('Nutrition bar or meal replacement bar, NFS')],
  ['built bar', record('Nutrition bar or meal replacement bar, NFS')],
  ['atkins shake', record('Nutritional drink or shake, ready-to-drink, NFS')],
  ['prime hydration drink', record('Nutritional drink or shake, ready-to-drink, NFS')],
  ['shake shack shackburger', record('Nutritional drink or shake, ready-to-drink, NFS')],
  ['canes sauce', record('Spaghetti sauce')],
  ['polynesian sauce', record('Spaghetti sauce')],
  ['yum yum sauce', record('Spaghetti sauce')],
  ['milk duds', record('Milk, NFS')],
  ['choc milk', record('Milk, NFS')],
  ['sugar daddy', record('Sugar, NFS')],
  ['fun dip', record('Dip, NFS')],
  ['whoppers malted milk balls', record('Milk, malted')],
  ['red lobster biscuits', record('Lobster')],
  ['dairy queen blizzard', record('Non-dairy milk, NFS')],
  ['franks red hot', record('Peppers, hot chili, red, raw')],
  ['prime rib', record('Ribs, NFS')],
  ['c4 energy drink', record('Celsius Energy Drink', { brand: 'Celsius', sourceLabel: 'Brand verified' })],
  ['ghost energy drink', record('Celsius Energy Drink', { brand: 'Celsius', sourceLabel: 'Brand verified' })],
  ['orgain protein shake', record('Fairlife Core Power 26g Protein Shake', { brand: 'Fairlife', sourceLabel: 'Brand verified' })],
  ['chilis chips and queso', record('Quest BBQ Protein Chips', { brand: 'Quest', sourceLabel: 'Brand verified' })],
  ['tim hortons double double', record('Double cheeseburger (McDonalds)')],
  ['in n out double double', record('Double cheeseburger (McDonalds)')],
  ['hashbrown mcdonalds', record("McDONALD'S, Cheeseburger")],
  ['papa murphys pizza', record("PAPA JOHN'S 14\" Cheese Pizza, Original Crust")],
  ['boston baked beans candy', record('Baked beans')],
  ['ensure original vanilla', record('Soymilk, original and vanilla, unfortified')],
  ['perfect bar peanut butter', record('Peanut butter sandwich, with regular peanut butter, on white bread')],
  ['dunkin glazed donut', record("Boardwalk Frozen Treats, LLC DUNKIN' DONUTS COFFEE FLAVORED ICE CREAM, DUNKIN' DONUTS COFFEE")],
];

const rightMatches: Array<[string, FoodSearchResult]> = [
  ['mike and ikes', record('Just Born, Inc. MIKE AND IKE ORIGINAL FRUITS')],
  ['jersey mikes italian sub', record("Jersey Mike's Original Italian Sub", { brand: "Jersey Mike's", restaurant: "Jersey Mike's", sourceLabel: 'Restaurant verified' })],
  ['cracker jack', record('Frito-Lay CRACKER JACK Original Caramel Coated Popcorn & Peanuts')],
  ['Kit', record('KitKat Milk Chocolate', { calories: 210, protein: 3, carbs: 27, fat: 11 })],
  ['Kit kat', record('KitKat Milk Chocolate', { calories: 210, protein: 3, carbs: 27, fat: 11 })],
  ['Mc', record("McDonald's McDouble", { brand: "McDonald's" })],
  ['chikfila nugs', record('Chick-fil-A Nuggets 8 count', { brand: 'Chick-fil-A' })],
  ['hot cheeots', record("Cheetos Crunchy Flamin' Hot")],
  ['mcdonlads', record("McDonald's McDouble")],
  ['white claw', record('White Claw Hard Seltzer Black Cherry', { brand: 'White Claw' })],
  ['kind bar', record('KIND Bar Dark Chocolate Nuts & Sea Salt', { brand: 'KIND' })],
  ['protein shake', record('Nutritional drink or shake, high protein, ready-to-drink, NFS')],
];

describe('food search name collisions', () => {
  it.each(wrongMatches)('never shows a different food for "%s"', (query, wrong) => {
    const results = gateFoodSearchResults([query], [wrong]);
    expect(results.filter((result) => !result.needsReview)).toEqual([]);
  });

  it.each(rightMatches)('keeps the right food for "%s"', (query, right) => {
    const results = gateFoodSearchResults([query], [right]);
    expect(results).toHaveLength(1);
    expect(results[0]?.needsReview).toBe(false);
  });

  it('lets the AI resolver phrasing vouch for a typo', () => {
    const nuggets = record('Chicken Nuggets', { brand: 'Chick-fil-A' });
    expect(gateFoodSearchResults(['chkfla nggts', 'Chick-fil-A nuggets'], [nuggets])).toHaveLength(1);
  });

  it('drops another brand when the person named one, even if a rewrite matches it', () => {
    const jif = record('Jif Creamy Peanut Butter', { brand: 'Jif' });
    const peterPan = record('Peter Pan Creamy Peanut Butter', { brand: 'Peter Pan' });
    const results = gateFoodSearchResults(['peter pan peanut butter', 'peanut butter'], [jif, peterPan]);
    expect(results.map((result) => [result.name, result.needsReview])).toEqual([
      ['Peter Pan Creamy Peanut Butter', false],
    ]);
  });

  it('flags a record that only matches a rewritten query when others match what was typed', () => {
    const generic = record('Peanut butter, smooth');
    const store = record('Simply Nature Creamy Peanut Butter', { brand: 'Simply Nature' });
    const results = gateFoodSearchResults(['simply nature peanut butter', 'peanut butter'], [generic, store]);
    expect(results.map((result) => [result.name, result.needsReview])).toEqual([
      ['Simply Nature Creamy Peanut Butter', false],
      ['Peanut butter, smooth', true],
    ]);
  });

  it('does not let an all-filler alias vouch for an unrelated record', () => {
    expect(gateFoodSearchResults(['mike and ikes', 'candy'], [record("Jersey Mike's Turkey Sub Regular", { brand: "Jersey Mike's" })])).toEqual([]);
  });
});

describe('impossible label math', () => {
  it('flags calories that cannot come from the macros', () => {
    expect(hasImpossibleMacros({ calories: 68, protein: 1, carbs: 14, fat: 5 })).toBe(true); // Funyuns record
    expect(hasImpossibleMacros({ calories: 120, protein: 7, carbs: 27, fat: 3 })).toBe(true); // Margherita pizza record
    expect(hasImpossibleMacros({ calories: 150, protein: 42, carbs: 6, fat: 3 })).toBe(true); // Fairlife 42 g estimate
  });

  it('accepts honest labels, including high-fiber and sugar-alcohol bars', () => {
    expect(hasImpossibleMacros({ calories: 230, protein: 42, carbs: 6, fat: 3.5 })).toBe(false); // Core Power Elite
    expect(hasImpossibleMacros({ calories: 190, protein: 21, carbs: 22, fat: 8 })).toBe(false); // Quest bar
    expect(hasImpossibleMacros({ calories: 150, protein: 28, carbs: 11, fat: 2 })).toBe(false); // David bar
    expect(hasImpossibleMacros({ calories: 0, protein: 0, carbs: 0, fat: 0 })).toBe(false); // Diet soda
  });

  it('moves an impossible record behind honest ones and marks it for review', () => {
    const bad = record('Funyuns Flavored Rings', { calories: 68, protein: 1, carbs: 14, fat: 5 });
    const good = record('Funyuns Onion Flavored Rings', { calories: 140, protein: 2, carbs: 18, fat: 7 });
    const results = gateFoodSearchResults(['funyuns'], [bad, good]);
    expect(results.map((result) => [result.name, result.needsReview])).toEqual([
      ['Funyuns Onion Flavored Rings', false],
      ['Funyuns Flavored Rings', true],
    ]);
  });
});
