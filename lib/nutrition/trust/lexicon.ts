export const foodVariantGroups = [
  ['diet', 'zero', 'zero sugar', 'sugar free', 'sugar-free', 'no sugar'],
  ['decaf', 'decaffeinated'],
  ['skim', 'nonfat', 'fat free', 'fat-free', '0%'],
  ['1%', 'low fat', 'low-fat'],
  ['2%', 'reduced fat', 'reduced-fat'],
  ['whole milk', 'full fat', 'full-fat'],
  ['unsweetened'],
  ['plain'],
  ['oat milk', 'almond milk', 'soy milk', 'coconut milk', 'cashew milk', 'rice milk', 'pea milk'],
  ['low sodium', 'reduced sodium', 'no salt added'],
  ['whole wheat', 'whole grain'],
  ['brown rice'],
] as const;

export const foodVariantFamilies = [
  { name: 'soda sweetener', appliesTo: ['soda', 'cola', 'coke', 'sprite', 'pepsi', 'soft drink', 'pop', 'gatorade', 'red bull'], groups: [['diet', 'zero', 'zero sugar', 'sugar free', 'sugar-free', 'no sugar'], ['regular', 'classic']], defaults: [1] },
  { name: 'caffeine', appliesTo: ['coffee', 'latte', 'espresso', 'tea'], groups: [['decaf', 'decaffeinated'], ['regular']], defaults: [1] },
  { name: 'milk fat', appliesTo: ['milk', 'yogurt', 'yoghurt', 'cheese'], groups: [['skim', 'nonfat', 'fat free', 'fat-free', '0%'], ['1%', 'low fat', 'low-fat'], ['2%', 'reduced fat', 'reduced-fat'], ['whole', 'whole milk', 'full fat', 'full-fat', '3.25%']], defaults: [2] },
  { name: 'mayo fat', appliesTo: ['mayo', 'mayonnaise'], groups: [['light', 'lite'], ['regular']], defaults: [1] },
  { name: 'sweetness', appliesTo: ['tea', 'coffee', 'milk', 'yogurt', 'cereal', 'soda', 'cola', 'drink', 'lemonade', 'shake'], groups: [['unsweetened', 'no sugar'], ['sweet', 'sweetened', 'original']], defaults: [1] },
  { name: 'flavor', appliesTo: ['shake', 'protein', 'bar', 'yogurt', 'milk', 'ice cream', 'cereal', 'oatmeal'], groups: [['plain'], ['vanilla'], ['chocolate'], ['strawberry'], ['honey'], ['maple'], ['blueberry']], defaults: [0] },
  { name: 'milk type', appliesTo: ['milk', 'latte', 'coffee', 'cereal', 'smoothie', 'shake'], groups: [['oat milk'], ['almond milk'], ['soy milk'], ['coconut milk'], ['cashew milk'], ['rice milk'], ['pea milk'], ['dairy milk', 'whole milk', 'skim milk', '2% milk', 'milk']], defaults: [7] },
  { name: 'sodium', appliesTo: ['soy sauce', 'sauce', 'broth', 'beans', 'soup'], groups: [['low sodium', 'reduced sodium', 'no salt added'], ['regular']], defaults: [1] },
  { name: 'rice color', appliesTo: ['rice'], groups: [['brown rice'], ['white rice']], defaults: [1] },
  { name: 'bread grain', appliesTo: ['bread', 'toast', 'sandwich', 'sub', 'burger', 'bun', 'wrap'], groups: [['whole wheat', 'whole grain'], ['white bread']], defaults: [1] },
  { name: 'egg type', appliesTo: ['egg', 'eggs'], groups: [['egg white', 'egg whites'], ['whole egg', 'whole eggs']], defaults: [1] },
] as const;

export const compositeDishWords = new Set([
  'salad', 'sandwich', 'sub', 'wrap', 'pie', 'soup', 'stew', 'bread', 'cake', 'muffin', 'cookie',
  'juice', 'sauce', 'dressing', 'bar', 'chips', 'crisps', 'nuggets', 'tenders', 'strips', 'dog',
  'cups', 'shake', 'smoothie', 'casserole', 'burrito', 'taco', 'pizza', 'roll', 'sushi', 'parfait',
  'pudding', 'latte', 'mocha', 'frappuccino', 'shortcake', 'burger', 'bun', 'orange chicken', 'coconut oil',
  'oat milk', 'almond milk', 'coconut milk', 'chocolate milk', 'milkshake',
]);

export const cookedDrySensitiveFoods = new Set([
  'rice', 'pasta', 'noodles', 'oats', 'oatmeal', 'quinoa', 'couscous', 'barley', 'lentils', 'beans',
  'chickpeas', 'grits', 'farro',
]);

export const rawCookedSensitiveFoods = new Set(['chicken', 'beef', 'pork', 'turkey', 'fish', 'salmon', 'tuna', 'shrimp', 'bacon']);

export const productNamesContainingUnits = [
  'cup noodles', 'reese peanut butter cups', 'reeses peanut butter cups', 'cup of joe', 'big mac', 'quarter pounder', 'whopper jr', 'footlong',
  'half and half', 'fun size', 'snack pack', 'pop tarts', 'power bowl', 'slice', 'muffin cups',
] as const;

export const householdPortionDefaults: Array<{ pattern: RegExp; amount: number; unit: string; grams?: number; milliliters?: number; source: string }> = [
  // Source: USDA FoodData Central SR Legacy, nuts and seeds, 1 oz (28.35 g).
  { pattern: /\bhandful\b.{0,24}\b(?:almonds?|nuts?|seeds?|peanuts?|cashews?)\b/i, amount: 1, unit: 'handful', grams: 28, source: 'USDA FDC: 1 oz nuts = 28.35 g' },
  // Source: USDA FoodData Central FNDDS, carbonated beverage, 1 can = 355 ml.
  { pattern: /\bcan\b.{0,24}\b(?:soda|cola|soft drink|pop)\b/i, amount: 1, unit: 'can', milliliters: 355, source: 'USDA FNDDS: can beverage portion = 355 ml' },
  // Source: USDA FoodData Central FNDDS, espresso, one shot = 30 ml.
  { pattern: /\bshot\b.{0,24}\bespresso\b/i, amount: 1, unit: 'shot', milliliters: 30, source: 'USDA FNDDS: espresso shot = 30 ml' },
  // Source: USDA FoodData Central FNDDS, bottled water portion = 500 ml.
  { pattern: /\bbottle\b.{0,24}\bwater\b/i, amount: 1, unit: 'bottle', milliliters: 500, source: 'USDA FNDDS: water bottle portion = 500 ml' },
  // Source: Starbucks published beverage sizes (US): Tall 12 fl oz.
  { pattern: /\bstarbucks\b.{0,30}\btall\b/i, amount: 12, unit: 'fl oz', milliliters: 354.9, source: 'Starbucks US menu: Tall = 12 fl oz' },
  // Source: Starbucks published beverage sizes (US): Grande 16 fl oz.
  { pattern: /\bstarbucks\b.{0,30}\bgrande\b/i, amount: 16, unit: 'fl oz', milliliters: 473.2, source: 'Starbucks US menu: Grande = 16 fl oz' },
  // Source: Starbucks published beverage sizes (US): Venti hot 20 fl oz.
  { pattern: /\bstarbucks\b.{0,30}\bventi\b(?! iced)/i, amount: 20, unit: 'fl oz', milliliters: 591.5, source: 'Starbucks US menu: Venti hot = 20 fl oz' },
  // Source: Starbucks published beverage sizes (US): Venti iced 24 fl oz.
  { pattern: /\bstarbucks\b.{0,30}\bventi iced\b/i, amount: 24, unit: 'fl oz', milliliters: 710, source: 'Starbucks US menu: Venti iced = 24 fl oz' },
];

export const foodDensityBands = [
  { name: 'leafy vegetables', pattern: /\b(?:spinach|lettuce|kale|arugula|chard)\b/i, min: 5, max: 60 },
  { name: 'fruit', pattern: /\b(?:apple|banana|orange|berries|berry|grapes|peach|pear|melon|mango|pineapple|strawberries|blueberries)\b/i, min: 15, max: 120 },
  { name: 'cooked grains', pattern: /\b(?:cooked|prepared|boiled|steamed)\b.{0,24}\b(?:rice|pasta|noodles|oatmeal|quinoa|beans|lentils)\b|\b(?:cooked rice|cooked pasta|cooked oatmeal|cooked quinoa|cooked beans|cooked lentils)\b/i, min: 50, max: 200 },
  { name: 'dry grains', pattern: /\b(?:dry|uncooked|rolled)\b.{0,24}\b(?:rice|pasta|noodles|oats|quinoa|couscous)\b|\b(?:dry rice|dry pasta|rolled oats)\b/i, min: 300, max: 420 },
  { name: 'lean meat and fish', pattern: /\b(?:chicken breast|turkey breast|lean beef|salmon|tuna|shrimp|cod|tilapia)\b/i, min: 90, max: 260 },
  { name: 'fatty meat', pattern: /\b(?:bacon|sausage|ribeye|pork belly|ground beef)\b/i, min: 180, max: 480 },
  { name: 'eggs', pattern: /\b(?:egg|eggs|egg white)\b/i, min: 120, max: 220 },
  { name: 'cheese', pattern: /\b(?:cheddar|mozzarella|parmesan|swiss|hard cheese)\b|(?<!cottage )\bcheese\b/i, min: 200, max: 450 },
  { name: 'nuts and seeds', pattern: /\b(?:almond|walnut|cashew|peanut|pistachio|pecan|chia|flax|sunflower seed|nut butter)\b/i, min: 500, max: 720 },
  { name: 'oils and butter', pattern: /\b(?:olive oil|vegetable oil|canola oil|butter|ghee)\b/i, min: 700, max: 900 },
  { name: 'regular soda and juice', pattern: /\b(?:soda|soft drink|cola|orange juice|apple juice|lemonade)\b/i, min: 30, max: 65 },
  { name: 'diet drinks', pattern: /\b(?:diet|zero|sugar free|sugar-free)\b.{0,24}\b(?:soda|cola|drink|gatorade|red bull)\b/i, min: 0, max: 5 },
  { name: 'black coffee and tea', pattern: /\b(?:black coffee|plain coffee|unsweetened tea|black tea|green tea)\b/i, min: 0, max: 5 },
  { name: 'dairy milk', pattern: /\b(?:whole milk|skim milk|2% milk|1% milk|cow milk)\b/i, min: 30, max: 80 },
  { name: 'plant milk', pattern: /\b(?:oat milk|almond milk|soy milk|coconut milk|cashew milk|rice milk|pea milk)\b/i, min: 10, max: 70 },
] as const;
