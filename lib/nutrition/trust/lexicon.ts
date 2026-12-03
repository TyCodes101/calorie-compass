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

export const compositeDishWords = new Set([
  'salad', 'sandwich', 'sub', 'wrap', 'pie', 'soup', 'stew', 'bread', 'cake', 'muffin', 'cookie',
  'juice', 'sauce', 'dressing', 'bar', 'chips', 'crisps', 'nuggets', 'tenders', 'strips', 'dog',
  'cups', 'shake', 'smoothie', 'casserole', 'burrito', 'taco', 'pizza', 'roll', 'sushi', 'parfait',
  'pudding', 'latte', 'mocha', 'frappuccino',
]);

export const cookedDrySensitiveFoods = new Set([
  'rice', 'pasta', 'noodles', 'oats', 'oatmeal', 'quinoa', 'couscous', 'barley', 'lentils', 'beans',
  'chickpeas', 'grits', 'farro',
]);

export const rawCookedSensitiveFoods = new Set(['chicken', 'beef', 'pork', 'turkey', 'fish', 'salmon', 'tuna', 'shrimp', 'bacon']);

export const productNamesContainingUnits = [
  'cup noodles', 'reese peanut butter cups', 'big mac', 'quarter pounder', 'whopper jr', 'footlong',
  'half and half', 'fun size', 'snack pack', 'pop tarts',
] as const;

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
