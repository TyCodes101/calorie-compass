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
