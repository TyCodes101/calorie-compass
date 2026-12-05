import { getCatalogFoods } from '@/lib/nutrition/catalog';
import { brandLexicon, normalizeBrandText } from '@/lib/nutrition/trust/brandLexicon';

/**
 * Spelling and slang correction for Food Search, against a vocabulary of food words: the verified
 * catalog's names and aliases, the brand lexicon, and common foods. A word is corrected only when it
 * isn't already a vocabulary word and exactly one vocabulary word is closest ("spagetti" ->
 * spaghetti, "samon" -> salmon, "brocoli" -> broccoli).
 */
const commonFoods = `
apple apples applesauce apricot artichoke arugula asparagus avocado bacon bagel baguette banana bananas
barbecue barley basil bean beans beef beer beet berries biscuit biscuits blackberries blueberries bologna
bratwurst bread breadsticks breakfast brisket broccoli brownie brownies brussels burger burrito burritos
butter buttermilk cabbage caesar cake calamari cantaloupe caramel carrot carrots cashews casserole
cauliflower celery cereal cheddar cheese cheeseburger cheesecake cherries chicken chickpeas chili chips
chocolate chorizo chowder cinnamon clams coconut coffee coleslaw cookie cookies corn cornbread couscous
crab crackers cranberries cream creamer croissant croutons cucumber cupcake curry custard dates donut
donuts doughnut dressing dumplings edamame eggplant eggs egg enchilada enchiladas espresso fajita fajitas
falafel fettuccine fish flatbread fries frosting fruit garlic gelato gnocchi granola grapefruit grapes
gravy guacamole gumbo gyro halibut ham hamburger hashbrown hashbrowns hazelnut hummus jalapeno jambalaya
jelly jerky juice kale ketchup kielbasa kiwi lasagna latte lemonade lemon lentils lettuce lime linguine
lobster macaroni mango margarita marinara mayonnaise meatballs meatloaf melon milk milkshake muffin
mushrooms mustard nachos noodles nuggets oatmeal oats olive olives omelet omelette onion onions orange
pancake pancakes papaya parmesan pasta peach peaches peanut peanuts pear pears peas pecan pepperoni
peppers pesto pickle pickles pie pineapple pistachio pita pizza plantain popcorn pork potato potatoes
pretzel pretzels prosciutto protein pudding pumpkin quesadilla quesadillas quiche quinoa raisins ramen
ranch raspberries ravioli rice risotto salad salami salmon salsa sandwich sardines sausage scallops
scrambled shrimp smoothie soda sorbet soup sourdough spaghetti spinach squash steak stew strawberries
strawberry sushi syrup taco tacos tamale tangerine tea teriyaki tilapia toast tofu tomato tomatoes
tortilla tortillas tuna turkey vanilla vegetables waffle waffles walnuts watermelon wings wrap yogurt
zucchini sandwich sandwiches burrito bowl breakfast
`;

/** Slang and shorthand that no edit distance finds. */
const slang: Record<string, string> = {
  za: 'pizza',
  'choc milk': 'chocolate milk',
  choc: 'chocolate',
  avo: 'avocado',
  boba: 'bubble tea',
  nugs: 'nuggets',
  nuggies: 'nuggets',
  chkn: 'chicken',
  brekfast: 'breakfast',
  sammich: 'sandwich',
  sammy: 'sandwich',
  quesadila: 'quesadilla',
  guac: 'guacamole',
  marg: 'margarita',
  frapp: 'frappuccino',
  frappe: 'frappuccino',
};

let vocabulary: Set<string> | null = null;

function words(text: string) {
  return normalizeBrandText(text).trim().split(' ').filter((word) => word.length > 1);
}

function getVocabulary() {
  if (vocabulary) return vocabulary;
  const all = new Set(words(commonFoods));
  for (const food of getCatalogFoods()) {
    for (const word of words([food.canonicalName, food.brand ?? '', ...food.aliases].join(' '))) all.add(word);
  }
  for (const entry of brandLexicon) {
    for (const word of words([entry.canonical, ...entry.aliases].join(' '))) all.add(word);
  }
  vocabulary = all;
  return all;
}

function editDistance(a: string, b: string, limit: number) {
  if (Math.abs(a.length - b.length) > limit) return limit + 1;
  let previous = Array.from({ length: b.length + 1 }, (_, index) => index);
  for (let i = 1; i <= a.length; i += 1) {
    const current = [i];
    let best = i;
    for (let j = 1; j <= b.length; j += 1) {
      const cost = a[i - 1] === b[j - 1] ? 0 : 1;
      current[j] = Math.min(previous[j]! + 1, current[j - 1]! + 1, previous[j - 1]! + cost);
      best = Math.min(best, current[j]!);
    }
    if (best > limit) return limit + 1;
    previous = current;
  }
  return previous[b.length]!;
}

/** Returns the corrected query, or null when nothing needed fixing. */
export function correctFoodQuery(query: string): string | null {
  const vocab = getVocabulary();
  let text = normalizeBrandText(query).trim();
  let changed = false;
  for (const [from, to] of Object.entries(slang).sort((left, right) => right[0].length - left[0].length)) {
    const pattern = new RegExp(`(^| )${from}( |$)`, 'g');
    if (pattern.test(text)) {
      text = text.replace(pattern, `$1${to}$2`);
      changed = true;
    }
  }
  const corrected = text.split(' ').map((word) => {
    if (word.length < 4 || /\d/.test(word) || vocab.has(word) || vocab.has(word.replace(/s$/, ''))) return word;
    const limit = word.length >= 8 ? 2 : 1;
    let best: string | null = null;
    let bestDistance = limit + 1;
    let tie = false;
    for (const candidate of vocab) {
      if (candidate.length < 4) continue;
      const distance = editDistance(word, candidate, limit);
      if (distance < bestDistance) {
        best = candidate;
        bestDistance = distance;
        tie = false;
      } else if (distance === bestDistance && candidate !== best) {
        tie = true;
      }
    }
    if (!best || bestDistance > limit || tie) return word;
    changed = true;
    return best;
  });
  return changed ? corrected.join(' ') : null;
}
