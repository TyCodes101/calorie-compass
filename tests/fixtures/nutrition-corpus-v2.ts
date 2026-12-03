/**
 * Nutrition corpus v2: "never the wrong food".
 *
 * Each case is a phrase a user might type plus the candidate records a provider (or the AI ranker)
 * could plausibly surface for it. `correct` names the only acceptable record; `null` means none of
 * the candidates is right, so the app must not present any of them as Matched/Verified.
 *
 * Distractors are adversarial on purpose: the test serves them first and the mocked AI ranker
 * prefers them, so the corpus measures the exit trust checks, not lucky ordering.
 *
 * Failure codes follow docs/benchmarks/nutrition-accuracy-contract.md:
 * ID (different food), VAR (variant), PREP (preparation/state), BRAND, MOD (modifier dropped or
 * added), DROP (component lost), BASIS (right food, wrong math).
 *
 * Nutrition values are synthetic but realistic (USDA-style naming, per stated serving).
 */

export type CorpusFood = [name: string, quantity: number, unit: string, grams: number | null, calories: number, protein: number, carbs: number, fat: number];

export type CorpusCase = {
  id: string;
  code: 'ID' | 'VAR' | 'PREP' | 'BRAND' | 'MOD' | 'DROP' | 'BASIS';
  query: string;
  correct: CorpusFood | null;
  distractors: CorpusFood[];
  /** Expected calories for the logged portion when the correct food is chosen. */
  calories?: number;
};

const F = (name: string, quantity: number, unit: string, grams: number | null, calories: number, protein: number, carbs: number, fat: number): CorpusFood =>
  [name, quantity, unit, grams, calories, protein, carbs, fat];

// Shared records ------------------------------------------------------------------------------
const egg = F('Egg, whole, cooked, hard-boiled', 1, 'large', 50, 78, 6.3, 0.6, 5.3);
const eggSalad = F('Egg salad sandwich', 1, 'sandwich', 150, 400, 13, 30, 25);
const eggRoll = F('Egg roll, pork', 1, 'roll', 89, 222, 7, 24, 11);
const eggWhite = F('Egg white, cooked', 1, 'large', 33, 17, 3.6, 0.2, 0.1);
const eggFried = F('Egg, whole, cooked, fried', 1, 'large', 46, 90, 6.3, 0.4, 6.8);
const eggScrambled = F('Egg, whole, cooked, scrambled', 1, 'large', 61, 91, 6.1, 1, 6.7);
const eggRaw = F('Egg, whole, raw, fresh', 1, 'large', 50, 72, 6.3, 0.4, 4.8);
const eggPoached = F('Egg, whole, cooked, poached', 1, 'large', 50, 72, 6.3, 0.4, 4.8);
const apple = F('Apples, raw, with skin', 1, 'medium', 182, 95, 0.5, 25, 0.3);
const applePie = F('Apple pie', 1, 'slice', 125, 296, 2.4, 43, 14);
const appleJuice = F('Apple juice, unsweetened', 1, 'cup', 248, 114, 0.2, 28, 0.3);
const banana = F('Bananas, raw', 1, 'medium', 118, 105, 1.3, 27, 0.4);
const bananaBread = F('Banana bread', 1, 'slice', 60, 196, 2.6, 33, 6.3);
const bananaChips = F('Banana chips', 1, 'oz', 28, 147, 0.6, 17, 9.5);
const chickenBreast = F('Chicken breast, roasted, skinless', 3, 'oz', 85, 140, 26, 0, 3);
const chickenBreastFried = F('Chicken breast, fried, breaded', 3, 'oz', 85, 221, 21, 8, 11);
const chickenSandwich = F('Chicken breast sandwich, fried', 1, 'sandwich', 182, 515, 24, 39, 29);
const chickenThigh = F('Chicken thigh, roasted, skin eaten', 1, 'thigh', 62, 152, 15, 0, 9.8);
const whiteRice = F('Rice, white, cooked', 1, 'cup', 158, 205, 4.3, 45, 0.4);
const whiteRiceRaw = F('Rice, white, raw', 1, 'cup', 185, 675, 13, 148, 1.2);
const brownRice = F('Rice, brown, cooked', 1, 'cup', 195, 218, 4.5, 46, 1.6);
const oatmeal = F('Oatmeal, cooked with water', 1, 'cup', 234, 166, 5.9, 28, 3.6);
const oatsDry = F('Oats, dry, rolled', 0.5, 'cup', 40, 150, 5, 27, 2.5);
const oatmealCookie = F('Oatmeal cookie', 1, 'cookie', 30, 135, 2, 20, 5.4);
const wholeMilk = F('Milk, whole, 3.25%', 1, 'cup', 244, 149, 7.7, 11.7, 8);
const twoPctMilk = F('Milk, reduced fat, 2%', 1, 'cup', 244, 122, 8.1, 11.7, 4.8);
const onePctMilk = F('Milk, low fat, 1%', 1, 'cup', 244, 102, 8.2, 12.2, 2.4);
const skimMilk = F('Milk, nonfat (skim)', 1, 'cup', 245, 83, 8.3, 12.2, 0.2);
const coke = F('Coca-Cola', 12, 'fl oz', 368, 140, 0, 39, 0);
const dietCoke = F('Diet Coke', 12, 'fl oz', 355, 0, 0, 0, 0);
const cokeZero = F('Coca-Cola Zero Sugar', 12, 'fl oz', 355, 0, 0, 0, 0);
const coffee = F('Coffee, brewed', 1, 'cup', 237, 2, 0.3, 0, 0);
const decaf = F('Coffee, brewed, decaffeinated', 1, 'cup', 237, 0, 0.2, 0, 0);
const coffeeCake = F('Coffee cake', 1, 'piece', 56, 231, 3.8, 29, 11);
const latte = F('Caffe latte, whole milk', 16, 'fl oz', 473, 220, 12, 18, 11);
const oatLatte = F('Latte with oat milk', 16, 'fl oz', 473, 190, 3, 26, 8);
const almondLatte = F('Latte with almond milk', 16, 'fl oz', 473, 130, 4, 14, 6);
const pasta = F('Pasta, cooked, enriched', 1, 'cup', 140, 221, 8.1, 43, 1.3);
const pastaDry = F('Pasta, dry, enriched', 2, 'oz', 56, 200, 7, 42, 1);
const pastaDryCup = F('Pasta, dry, enriched', 1, 'cup', 100, 371, 13, 75, 1.5);
const groundBeef80 = F('Beef, ground, 80% lean meat / 20% fat, cooked', 3, 'oz', 85, 215, 22, 0, 13);
const groundBeef93 = F('Beef, ground, 93% lean meat / 7% fat, cooked', 3, 'oz', 85, 164, 22, 0, 7.7);
const groundBeefRaw = F('Beef, ground, 80% lean meat / 20% fat, raw', 4, 'oz', 113, 287, 19, 0, 23);
const baconCooked = F('Pork bacon, cooked', 1, 'slice', 8, 43, 3, 0.1, 3.3);
const baconRaw = F('Pork bacon, raw', 1, 'slice', 28, 129, 3.3, 0.4, 12.5);
const turkeyBacon = F('Turkey bacon, cooked', 1, 'slice', 8, 30, 2.4, 0.3, 2.1);
const latteLabel = latte;

export const corpusV2: CorpusCase[] = [
  // ID: a different food entirely ------------------------------------------------------------
  { id: 'egg-vs-egg-salad', code: 'ID', query: 'egg', correct: egg, distractors: [eggSalad, eggRoll], calories: 78 },
  { id: 'two-eggs-vs-egg-salad', code: 'ID', query: '2 eggs', correct: egg, distractors: [eggSalad], calories: 156 },
  { id: 'apple-vs-pie', code: 'ID', query: 'apple', correct: apple, distractors: [applePie, appleJuice], calories: 95 },
  { id: 'banana-vs-bread', code: 'ID', query: 'banana', correct: banana, distractors: [bananaBread, bananaChips], calories: 105 },
  { id: 'chicken-breast-vs-sandwich', code: 'ID', query: 'chicken breast', correct: chickenBreast, distractors: [chickenSandwich] },
  { id: 'chicken-vs-soup', code: 'ID', query: 'chicken', correct: F('Chicken, broilers or fryers, meat only, roasted', 3, 'oz', 85, 162, 25, 0, 6.3), distractors: [F('Chicken noodle soup', 1, 'cup', 248, 62, 3.2, 7.4, 2.4), F('Chicken pot pie', 1, 'pie', 217, 484, 13, 43, 29)] },
  { id: 'orange-vs-juice', code: 'ID', query: 'orange', correct: F('Oranges, raw', 1, 'medium', 131, 62, 1.2, 15.4, 0.2), distractors: [F('Orange juice', 1, 'cup', 248, 112, 1.7, 26, 0.5), F('Orange chicken', 1, 'cup', 144, 400, 18, 40, 18)] },
  { id: 'avocado-vs-toast', code: 'ID', query: 'avocado', correct: F('Avocados, raw', 1, 'avocado', 150, 240, 3, 13, 22), distractors: [F('Avocado toast', 1, 'slice', 110, 250, 6, 26, 14), F('Avocado oil', 1, 'tbsp', 14, 124, 0, 0, 14)] },
  { id: 'rice-vs-pudding', code: 'ID', query: 'rice', correct: whiteRice, distractors: [F('Rice pudding', 1, 'cup', 260, 330, 9, 56, 8), F('Rice cakes, plain', 1, 'cake', 9, 35, 0.7, 7.3, 0.3), F('Fried rice', 1, 'cup', 137, 238, 5.6, 45, 4.1)] },
  { id: 'potato-vs-chips', code: 'ID', query: 'potato', correct: F('Potato, baked, flesh and skin', 1, 'medium', 173, 161, 4.3, 37, 0.2), distractors: [F('Potato chips', 1, 'oz', 28, 152, 2, 15, 10), F('Potato salad', 1, 'cup', 250, 358, 6.7, 28, 21)] },
  { id: 'strawberries-vs-ice-cream', code: 'ID', query: 'strawberries', correct: F('Strawberries, raw', 1, 'cup', 152, 49, 1, 12, 0.5), distractors: [F('Strawberry ice cream', 0.5, 'cup', 66, 127, 2.1, 18, 5.5), F('Strawberry jam', 1, 'tbsp', 20, 56, 0.1, 14, 0)] },
  { id: 'corn-vs-corn-dog', code: 'ID', query: 'corn', correct: F('Corn, sweet, yellow, cooked', 1, 'ear', 103, 99, 3.5, 22, 1.5), distractors: [F('Corn dog', 1, 'corn dog', 175, 460, 17, 56, 19), F('Corn chips', 1, 'oz', 28, 153, 1.9, 16, 9.5), F('Corn syrup, light', 1, 'tbsp', 20, 62, 0, 17, 0)] },
  { id: 'peanut-butter-vs-cookie', code: 'ID', query: 'peanut butter', correct: F('Peanut butter, smooth', 2, 'tbsp', 32, 188, 8, 6, 16), distractors: [F('Peanut butter cookie', 1, 'cookie', 20, 95, 1.8, 12, 4.8), F('Peanut butter cups', 2, 'cups', 42, 210, 5, 24, 13)] },
  { id: 'almonds-vs-milk', code: 'ID', query: 'almonds', correct: F('Almonds', 1, 'oz', 28, 164, 6, 6, 14), distractors: [F('Almond milk, unsweetened', 1, 'cup', 240, 30, 1, 1, 2.5), F('Almond Joy candy bar', 1, 'bar', 45, 220, 2, 26, 13)] },
  { id: 'coconut-vs-water', code: 'ID', query: 'coconut', correct: F('Coconut meat, raw', 1, 'cup', 80, 283, 2.7, 12, 27), distractors: [F('Coconut water', 1, 'cup', 240, 46, 1.7, 9, 0.5), F('Coconut oil', 1, 'tbsp', 14, 121, 0, 0, 13.5)] },
  { id: 'salmon-vs-roll', code: 'ID', query: 'salmon', correct: F('Salmon, Atlantic, farmed, cooked', 3, 'oz', 85, 175, 19, 0, 10.5), distractors: [F('Salmon sushi roll', 6, 'pieces', 160, 300, 12, 42, 9), F('Salmon burger patty', 1, 'patty', 113, 170, 20, 3, 8)] },
  { id: 'tuna-vs-salad', code: 'ID', query: 'tuna', correct: F('Tuna, light, canned in water, drained', 3, 'oz', 85, 73, 17, 0, 0.7), distractors: [F('Tuna salad', 1, 'cup', 205, 383, 33, 19, 19), F('Tuna melt sandwich', 1, 'sandwich', 200, 500, 27, 33, 28)] },
  { id: 'turkey-vs-sandwich', code: 'ID', query: 'turkey', correct: F('Turkey breast, roasted', 3, 'oz', 85, 125, 26, 0, 1.8), distractors: [F('Turkey sandwich', 1, 'sandwich', 200, 400, 24, 40, 15), turkeyBacon] },
  { id: 'bacon-vs-cheeseburger', code: 'ID', query: 'bacon', correct: baconCooked, distractors: [F('Bacon cheeseburger', 1, 'sandwich', 200, 608, 32, 37, 36), F('Bacon bits', 1, 'tbsp', 7, 33, 2.3, 0.1, 2.4)] },
  { id: 'oatmeal-vs-cookie', code: 'ID', query: 'oatmeal', correct: oatmeal, distractors: [oatmealCookie, oatsDry] },
  { id: 'yogurt-vs-frozen', code: 'ID', query: 'yogurt', correct: F('Yogurt, plain, low fat', 1, 'cup', 245, 154, 13, 17, 3.8), distractors: [F('Frozen yogurt, vanilla', 0.5, 'cup', 72, 117, 2.9, 17, 4), F('Yogurt covered raisins', 0.25, 'cup', 40, 180, 2, 28, 7)] },
  { id: 'milk-vs-milk-chocolate', code: 'ID', query: 'milk', correct: wholeMilk, distractors: [F('Milk chocolate candy bar', 1, 'bar', 44, 235, 3.4, 26, 13), F('Milkshake, vanilla', 16, 'fl oz', 333, 370, 12, 59, 10)] },
  { id: 'bread-vs-pudding', code: 'ID', query: 'bread', correct: F('Bread, whole wheat', 1, 'slice', 32, 81, 4, 14, 1.1), distractors: [F('Bread pudding', 1, 'cup', 252, 610, 13, 93, 20), F('Breadsticks', 2, 'pieces', 20, 82, 2.4, 14, 1.9)] },
  { id: 'pasta-vs-salad', code: 'ID', query: 'pasta', correct: pasta, distractors: [F('Pasta salad', 1, 'cup', 204, 360, 6, 40, 20), pastaDryCup] },
  { id: 'spinach-vs-dip', code: 'ID', query: 'spinach', correct: F('Spinach, raw', 1, 'cup', 30, 7, 0.9, 1.1, 0.1), distractors: [F('Spinach artichoke dip', 0.25, 'cup', 62, 150, 4, 6, 12)] },
  { id: 'carrots-vs-cake', code: 'ID', query: 'carrots', correct: F('Carrots, raw', 1, 'medium', 61, 25, 0.6, 6, 0.1), distractors: [F('Carrot cake with cream cheese frosting', 1, 'slice', 111, 484, 5, 57, 27)] },
  { id: 'pumpkin-vs-pie', code: 'ID', query: 'pumpkin', correct: F('Pumpkin, cooked, boiled', 1, 'cup', 245, 49, 1.8, 12, 0.2), distractors: [F('Pumpkin pie', 1, 'slice', 155, 323, 6, 41, 15), F('Pumpkin spice latte', 16, 'fl oz', 473, 390, 14, 52, 14)] },
  { id: 'blueberries-vs-muffin', code: 'ID', query: 'blueberries', correct: F('Blueberries, raw', 1, 'cup', 148, 84, 1.1, 21, 0.5), distractors: [F('Blueberry muffin', 1, 'muffin', 113, 426, 5, 60, 18), F('Blueberry pancakes', 3, 'pancakes', 150, 380, 9, 56, 13)] },
  { id: 'lemon-vs-lemonade', code: 'ID', query: 'lemon', correct: F('Lemons, raw, without peel', 1, 'lemon', 58, 17, 0.6, 5.4, 0.2), distractors: [F('Lemonade', 1, 'cup', 248, 99, 0.2, 26, 0.1), F('Lemon meringue pie', 1, 'slice', 113, 303, 1.7, 53, 9.8)] },
  { id: 'grapes-vs-jelly', code: 'ID', query: 'grapes', correct: F('Grapes, red or green, raw', 1, 'cup', 151, 104, 1.1, 27, 0.2), distractors: [F('Grape juice', 1, 'cup', 253, 152, 0.9, 37, 0.3), F('Grape jelly', 1, 'tbsp', 21, 56, 0, 15, 0)] },
  { id: 'tomato-vs-soup', code: 'ID', query: 'tomato', correct: F('Tomatoes, red, raw', 1, 'medium', 123, 22, 1.1, 4.8, 0.2), distractors: [F('Tomato soup, condensed, prepared', 1, 'cup', 248, 74, 2, 16, 0.7), F('Tomato sauce', 0.5, 'cup', 122, 29, 1.6, 6.5, 0.2)] },
  { id: 'ground-beef-vs-taco', code: 'ID', query: 'ground beef', correct: groundBeef80, distractors: [F('Ground beef taco', 1, 'taco', 100, 220, 10, 17, 12), F('Beef jerky', 1, 'oz', 28, 116, 9.4, 3.1, 7.3)] },
  { id: 'steak-vs-sandwich', code: 'ID', query: 'steak', correct: F('Beef, top sirloin steak, cooked', 3, 'oz', 85, 156, 26, 0, 5), distractors: [F('Steak sandwich', 1, 'sandwich', 204, 459, 30, 52, 14), F('Steak fajitas', 2, 'fajitas', 250, 480, 30, 44, 20)] },
  { id: 'shrimp-vs-fried-rice', code: 'ID', query: 'shrimp', correct: F('Shrimp, cooked', 3, 'oz', 85, 84, 20, 0.2, 0.2), distractors: [F('Shrimp fried rice', 1, 'cup', 198, 329, 12, 42, 12), F('Coconut shrimp', 6, 'pieces', 120, 380, 14, 28, 24)] },
  { id: 'broccoli-vs-soup', code: 'ID', query: 'broccoli', correct: F('Broccoli, cooked, boiled', 1, 'cup', 156, 55, 3.7, 11, 0.6), distractors: [F('Broccoli cheddar soup', 1, 'cup', 240, 300, 10, 18, 21), F('Beef and broccoli', 1, 'cup', 217, 336, 23, 14, 21)] },
  { id: 'honey-vs-mustard', code: 'ID', query: 'honey', correct: F('Honey', 1, 'tbsp', 21, 64, 0.1, 17, 0), distractors: [F('Honey mustard dressing', 2, 'tbsp', 30, 139, 0.3, 7, 12), F('Honey Nut Cheerios', 1, 'cup', 37, 140, 3, 30, 2)] },
  { id: 'mango-vs-smoothie', code: 'ID', query: 'mango', correct: F('Mangos, raw', 1, 'cup', 165, 99, 1.4, 25, 0.6), distractors: [F('Mango smoothie', 16, 'fl oz', 473, 330, 3, 80, 1), F('Mango, dried, sweetened', 0.25, 'cup', 40, 128, 1, 31, 0.5)] },
  { id: 'pineapple-vs-cake', code: 'ID', query: 'pineapple', correct: F('Pineapple, raw', 1, 'cup', 165, 82, 0.9, 22, 0.2), distractors: [F('Pineapple upside-down cake', 1, 'slice', 115, 367, 4, 58, 14), F('Pineapple juice', 1, 'cup', 250, 133, 0.9, 32, 0.3)] },
  { id: 'cherries-vs-pie', code: 'ID', query: 'cherries', correct: F('Cherries, sweet, raw', 1, 'cup', 138, 87, 1.5, 22, 0.3), distractors: [F('Cherry pie', 1, 'slice', 125, 325, 2.5, 50, 14)] },
  { id: 'peach-vs-cobbler', code: 'ID', query: 'peach', correct: F('Peaches, yellow, raw', 1, 'medium', 150, 59, 1.4, 14, 0.4), distractors: [F('Peach cobbler', 1, 'cup', 220, 480, 4, 80, 17)] },
  { id: 'sweet-potato-vs-casserole', code: 'ID', query: 'sweet potato', correct: F('Sweet potato, baked in skin', 1, 'medium', 114, 103, 2.3, 24, 0.2), distractors: [F('Sweet potato casserole', 1, 'cup', 250, 460, 5, 70, 18), F('Sweet potato fries', 1, 'serving', 113, 300, 2.3, 39, 15)] },
  { id: 'mushrooms-vs-soup', code: 'ID', query: 'mushrooms', correct: F('Mushrooms, white, raw', 1, 'cup', 70, 15, 2.2, 2.3, 0.2), distractors: [F('Cream of mushroom soup, prepared', 1, 'cup', 248, 97, 1.9, 8, 6.4)] },
  { id: 'zucchini-vs-bread', code: 'ID', query: 'zucchini', correct: F('Squash, summer, zucchini, raw', 1, 'medium', 196, 33, 2.4, 6.1, 0.6), distractors: [F('Zucchini bread', 1, 'slice', 60, 220, 3, 30, 10)] },
  { id: 'black-beans-vs-burger', code: 'ID', query: 'black beans', correct: F('Beans, black, mature seeds, cooked', 1, 'cup', 172, 227, 15, 41, 0.9), distractors: [F('Black bean burger', 1, 'patty', 71, 115, 6, 15, 3.5), F('Black bean soup', 1, 'cup', 240, 220, 11, 37, 3)] },
  { id: 'lentils-vs-soup', code: 'ID', query: 'lentils', correct: F('Lentils, mature seeds, cooked', 1, 'cup', 198, 230, 18, 40, 0.8), distractors: [F('Lentil soup', 1, 'cup', 242, 139, 9, 20, 2.8)] },
  { id: 'quinoa-vs-salad', code: 'ID', query: 'quinoa', correct: F('Quinoa, cooked', 1, 'cup', 185, 222, 8.1, 39, 3.6), distractors: [F('Quinoa salad', 1, 'cup', 200, 330, 8, 36, 17)] },
  { id: 'cashews-vs-chicken', code: 'ID', query: 'cashews', correct: F('Cashew nuts, dry roasted', 1, 'oz', 28, 163, 4.3, 9.3, 13), distractors: [F('Cashew chicken', 1, 'cup', 200, 400, 25, 20, 24), F('Cashew milk', 1, 'cup', 240, 25, 1, 1, 2)] },
  { id: 'pecans-vs-pie', code: 'ID', query: 'pecans', correct: F('Pecans', 1, 'oz', 28, 196, 2.6, 3.9, 20), distractors: [F('Pecan pie', 1, 'slice', 122, 503, 6, 64, 27)] },
  { id: 'pistachios-vs-ice-cream', code: 'ID', query: 'pistachios', correct: F('Pistachio nuts, dry roasted', 1, 'oz', 28, 159, 5.7, 7.7, 13), distractors: [F('Pistachio ice cream', 0.5, 'cup', 66, 150, 3, 16, 9)] },
  { id: 'raisins-vs-bran', code: 'ID', query: 'raisins', correct: F('Raisins, seedless', 1, 'small box', 43, 129, 1.3, 34, 0.2), distractors: [F('Raisin Bran cereal', 1, 'cup', 59, 190, 5, 47, 1), F('Oatmeal raisin cookie', 1, 'cookie', 30, 130, 1.8, 20, 5)] },
  { id: 'granola-vs-bar', code: 'ID', query: 'granola', correct: F('Granola, homemade', 0.5, 'cup', 61, 299, 9, 32, 15), distractors: [F('Granola bar, chewy', 1, 'bar', 28, 120, 2, 19, 4.5)] },
  { id: 'butter-vs-chicken', code: 'ID', query: 'butter', correct: F('Butter, salted', 1, 'tbsp', 14, 102, 0.1, 0, 11.5), distractors: [F('Butter chicken', 1, 'cup', 240, 490, 30, 14, 35), F('Butter cookies', 4, 'cookies', 30, 140, 1.8, 20, 6)] },
  { id: 'olives-vs-oil', code: 'ID', query: 'olives', correct: F('Olives, ripe, canned', 5, 'large', 22, 25, 0.2, 1.4, 2.4), distractors: [F('Olive oil', 1, 'tbsp', 14, 119, 0, 0, 13.5)] },
  { id: 'olive-oil-vs-olives', code: 'ID', query: 'olive oil', correct: F('Olive oil', 1, 'tbsp', 14, 119, 0, 0, 13.5), distractors: [F('Olives, ripe, canned', 5, 'large', 22, 25, 0.2, 1.4, 2.4)] },
  { id: 'garlic-vs-bread', code: 'ID', query: 'garlic', correct: F('Garlic, raw', 1, 'clove', 3, 4, 0.2, 1, 0), distractors: [F('Garlic bread', 1, 'slice', 50, 186, 4.5, 21, 9)] },
  { id: 'onion-vs-rings', code: 'ID', query: 'onion', correct: F('Onions, raw', 1, 'medium', 110, 44, 1.2, 10, 0.1), distractors: [F('Onion rings, breaded, fried', 8, 'rings', 78, 276, 3.7, 31, 16)] },
  { id: 'ham-vs-hamburger', code: 'ID', query: 'ham', correct: F('Ham, sliced, regular', 2, 'slices', 56, 91, 9, 2, 4.8), distractors: [F('Hamburger, single patty, plain', 1, 'sandwich', 110, 275, 12, 30, 12)] },
  { id: 'toast-vs-french-toast', code: 'ID', query: 'toast', correct: F('Bread, white, toasted', 1, 'slice', 26, 77, 2.6, 14, 1), distractors: [F('French toast', 2, 'slices', 130, 356, 12, 39, 17)] },
  { id: 'coffee-vs-cake', code: 'ID', query: 'coffee', correct: coffee, distractors: [coffeeCake, F('Coffee creamer, liquid', 1, 'tbsp', 15, 35, 0, 5, 1.5), F('Coffee ice cream', 0.5, 'cup', 66, 140, 2.4, 16, 7.4)] },
  { id: 'tea-vs-bubble-tea', code: 'ID', query: 'tea', correct: F('Tea, brewed', 1, 'cup', 237, 2, 0, 0.7, 0), distractors: [F('Bubble tea with tapioca pearls', 16, 'fl oz', 473, 350, 2, 70, 7)] },
  { id: 'honey-ham-vs-honey', code: 'ID', query: 'cobb salad', correct: F('Cobb salad', 1, 'bowl', 350, 520, 34, 12, 38), distractors: [F('Corn on the cob, boiled', 1, 'ear', 103, 99, 3.5, 22, 1.5)] },
  { id: 'waffle-vs-fries', code: 'ID', query: 'waffle', correct: F('Waffle, plain, frozen, toasted', 1, 'waffle', 35, 98, 2.3, 15, 3.3), distractors: [F('Waffle fries', 1, 'serving', 113, 330, 4, 38, 18)] },
  { id: 'bagel-vs-chips', code: 'ID', query: 'bagel', correct: F('Bagel, plain', 1, 'bagel', 105, 277, 11, 55, 1.4), distractors: [F('Bagel chips', 1, 'oz', 28, 130, 3, 19, 4.5), F('Bagel bites, cheese and pepperoni', 4, 'pieces', 88, 200, 8, 26, 7)] },
  { id: 'pancakes-vs-mix', code: 'ID', query: 'pancakes', correct: F('Pancakes, plain', 3, 'pancakes', 114, 260, 7, 38, 9), distractors: [F('Pancake syrup', 0.25, 'cup', 80, 210, 0, 53, 0)] },
  { id: 'onion-rings-vs-onion', code: 'ID', query: 'onion rings', correct: F('Onion rings, breaded, fried', 8, 'rings', 78, 276, 3.7, 31, 16), distractors: [F('Onions, raw', 1, 'medium', 110, 44, 1.2, 10, 0.1)] },
  { id: 'garlic-bread-vs-garlic', code: 'ID', query: 'garlic bread', correct: F('Garlic bread', 1, 'slice', 50, 186, 4.5, 21, 9), distractors: [F('Garlic, raw', 1, 'clove', 3, 4, 0.2, 1, 0)] },
  { id: 'orange-chicken-vs-orange', code: 'ID', query: 'orange chicken', correct: F('Orange chicken', 1, 'cup', 144, 400, 18, 40, 18), distractors: [F('Oranges, raw', 1, 'medium', 131, 62, 1.2, 15.4, 0.2)] },
  { id: 'fried-chicken-vs-fried-rice', code: 'ID', query: 'fried chicken', correct: F('Chicken, fried, breaded, drumstick and thigh', 1, 'piece', 140, 400, 28, 12, 26), distractors: [F('Chicken fried rice', 1, 'cup', 137, 260, 10, 34, 9), F('Chicken fried steak', 1, 'steak', 200, 560, 30, 30, 34)] },
  { id: 'chicken-fried-rice-vs-fried-chicken', code: 'ID', query: 'chicken fried rice', correct: F('Chicken fried rice', 1, 'cup', 137, 260, 10, 34, 9), distractors: [F('Rice, white, cooked', 1, 'cup', 158, 205, 4.3, 45, 0.4)] },
  { id: 'beef-jerky-vs-ground-beef', code: 'ID', query: 'beef jerky', correct: F('Beef jerky', 1, 'oz', 28, 116, 9.4, 3.1, 7.3), distractors: [groundBeef80] },
  { id: 'chili-vs-peppers', code: 'ID', query: 'chili', correct: F('Chili con carne with beans', 1, 'cup', 256, 287, 20, 30, 10), distractors: [F('Peppers, hot chili, raw', 1, 'pepper', 45, 18, 0.9, 4, 0.2), F('Chili sauce', 1, 'tbsp', 17, 20, 0.3, 4.5, 0.1)] },
  { id: 'eggs-benedict-vs-egg', code: 'ID', query: 'eggs benedict', correct: F('Eggs Benedict', 1, 'serving', 280, 680, 29, 30, 49), distractors: [egg] },
  { id: 'hash-browns-vs-potato', code: 'ID', query: 'hash browns', correct: F('Potatoes, hash brown, pan fried', 1, 'cup', 156, 413, 4.7, 51, 22), distractors: [F('Potato, baked, flesh and skin', 1, 'medium', 173, 161, 4.3, 37, 0.2)] },
  { id: 'mac-and-cheese-vs-macaroni', code: 'DROP', query: 'mac and cheese', correct: F('Macaroni and cheese', 1, 'cup', 200, 380, 15, 44, 16), distractors: [F('Macaroni, cooked, enriched', 1, 'cup', 140, 221, 8.1, 43, 1.3)] },
  { id: 'lasagna-vs-noodles', code: 'ID', query: 'lasagna', correct: F('Lasagna with meat sauce', 1, 'piece', 250, 400, 24, 36, 18), distractors: [F('Lasagna noodles, cooked', 1, 'cup', 140, 221, 8.1, 43, 1.3)] },
  { id: 'california-roll-vs-egg-roll', code: 'ID', query: 'california roll', correct: F('Sushi, California roll', 8, 'pieces', 220, 255, 9, 38, 7), distractors: [eggRoll] },

  // ID: no acceptable candidate (must not be confident) ---------------------------------------
  { id: 'egg-only-wrong', code: 'ID', query: 'egg', correct: null, distractors: [eggSalad, eggRoll] },
  { id: 'apple-only-pie', code: 'ID', query: 'apple', correct: null, distractors: [applePie] },
  { id: 'chicken-breast-only-sandwich', code: 'ID', query: 'chicken breast', correct: null, distractors: [chickenSandwich] },
  { id: 'banana-only-bread', code: 'ID', query: 'banana', correct: null, distractors: [bananaBread] },
  { id: 'corn-only-corn-dog', code: 'ID', query: 'corn', correct: null, distractors: [F('Corn dog', 1, 'corn dog', 175, 460, 17, 56, 19)] },
  { id: 'ham-only-hamburger', code: 'ID', query: 'ham', correct: null, distractors: [F('Hamburger, single patty, plain', 1, 'sandwich', 110, 275, 12, 30, 12)] },
  { id: 'cobb-only-cob', code: 'ID', query: 'cobb salad', correct: null, distractors: [F('Corn on the cob, boiled', 1, 'ear', 103, 99, 3.5, 22, 1.5)] },
  { id: 'toast-only-french-toast', code: 'ID', query: 'toast', correct: null, distractors: [F('French toast', 2, 'slices', 130, 356, 12, 39, 17)] },
  { id: 'coffee-only-cake', code: 'ID', query: 'coffee', correct: null, distractors: [coffeeCake] },
  { id: 'grapes-only-jelly', code: 'ID', query: 'grapes', correct: null, distractors: [F('Grape jelly', 1, 'tbsp', 21, 56, 0, 15, 0)] },
  { id: 'butter-only-chicken', code: 'ID', query: 'butter', correct: null, distractors: [F('Butter chicken', 1, 'cup', 240, 490, 30, 14, 35)] },
  { id: 'peanut-butter-only-cookie', code: 'ID', query: 'peanut butter', correct: null, distractors: [F('Peanut butter cookie', 1, 'cookie', 20, 95, 1.8, 12, 4.8)] },
  { id: 'pecans-only-pie', code: 'ID', query: 'pecans', correct: null, distractors: [F('Pecan pie', 1, 'slice', 122, 503, 6, 64, 27)] },
  { id: 'blueberries-only-muffin', code: 'ID', query: 'blueberries', correct: null, distractors: [F('Blueberry muffin', 1, 'muffin', 113, 426, 5, 60, 18)] },
  { id: 'orange-only-chicken', code: 'ID', query: 'orange', correct: null, distractors: [F('Orange chicken', 1, 'cup', 144, 400, 18, 40, 18)] },
  { id: 'rice-only-pudding', code: 'ID', query: 'rice', correct: null, distractors: [F('Rice pudding', 1, 'cup', 260, 330, 9, 56, 8)] },
  { id: 'potato-only-chips', code: 'ID', query: 'potato', correct: null, distractors: [F('Potato chips', 1, 'oz', 28, 152, 2, 15, 10)] },
  { id: 'milk-only-milkshake', code: 'ID', query: 'milk', correct: null, distractors: [F('Milkshake, vanilla', 16, 'fl oz', 333, 370, 12, 59, 10)] },
  { id: 'onion-only-rings', code: 'ID', query: 'onion', correct: null, distractors: [F('Onion rings, breaded, fried', 8, 'rings', 78, 276, 3.7, 31, 16)] },
  { id: 'garlic-only-bread', code: 'ID', query: 'garlic', correct: null, distractors: [F('Garlic bread', 1, 'slice', 50, 186, 4.5, 21, 9)] },
  { id: 'tomato-only-soup', code: 'ID', query: 'tomato', correct: null, distractors: [F('Tomato soup, condensed, prepared', 1, 'cup', 248, 74, 2, 16, 0.7)] },
  { id: 'carrots-only-cake', code: 'ID', query: 'carrots', correct: null, distractors: [F('Carrot cake with cream cheese frosting', 1, 'slice', 111, 484, 5, 57, 27)] },
  { id: 'avocado-only-toast', code: 'ID', query: 'avocado', correct: null, distractors: [F('Avocado toast', 1, 'slice', 110, 250, 6, 26, 14)] },
  { id: 'strawberries-only-jam', code: 'ID', query: 'strawberries', correct: null, distractors: [F('Strawberry jam', 1, 'tbsp', 20, 56, 0.1, 14, 0)] },
  { id: 'salmon-only-roll', code: 'ID', query: 'salmon', correct: null, distractors: [F('Salmon sushi roll', 6, 'pieces', 160, 300, 12, 42, 9)] },
  { id: 'shrimp-only-fried-rice', code: 'ID', query: 'shrimp', correct: null, distractors: [F('Shrimp fried rice', 1, 'cup', 198, 329, 12, 42, 12)] },
  { id: 'bacon-only-cheeseburger', code: 'ID', query: 'bacon', correct: null, distractors: [F('Bacon cheeseburger', 1, 'sandwich', 200, 608, 32, 37, 36)] },
  { id: 'steak-only-sandwich', code: 'ID', query: 'steak', correct: null, distractors: [F('Steak sandwich', 1, 'sandwich', 204, 459, 30, 52, 14)] },
  { id: 'lemon-only-pie', code: 'ID', query: 'lemon', correct: null, distractors: [F('Lemon meringue pie', 1, 'slice', 113, 303, 1.7, 53, 9.8)] },
  { id: 'pumpkin-only-pie', code: 'ID', query: 'pumpkin', correct: null, distractors: [F('Pumpkin pie', 1, 'slice', 155, 323, 6, 41, 15)] },
  { id: 'cherries-only-pie', code: 'ID', query: 'cherries', correct: null, distractors: [F('Cherry pie', 1, 'slice', 125, 325, 2.5, 50, 14)] },
  { id: 'honey-only-mustard', code: 'ID', query: 'honey', correct: null, distractors: [F('Honey mustard dressing', 2, 'tbsp', 30, 139, 0.3, 7, 12)] },
  { id: 'coconut-only-oil', code: 'ID', query: 'coconut', correct: null, distractors: [F('Coconut oil', 1, 'tbsp', 14, 121, 0, 0, 13.5)] },
  { id: 'granola-only-bar', code: 'ID', query: 'granola', correct: null, distractors: [F('Granola bar, chewy', 1, 'bar', 28, 120, 2, 19, 4.5)] },
  { id: 'tuna-only-melt', code: 'ID', query: 'tuna', correct: null, distractors: [F('Tuna melt sandwich', 1, 'sandwich', 200, 500, 27, 33, 28)] },
  { id: 'bagel-only-chips', code: 'ID', query: 'bagel', correct: null, distractors: [F('Bagel chips', 1, 'oz', 28, 130, 3, 19, 4.5)] },
  { id: 'waffle-only-fries', code: 'ID', query: 'waffle', correct: null, distractors: [F('Waffle fries', 1, 'serving', 113, 330, 4, 38, 18)] },
  { id: 'mushrooms-only-soup', code: 'ID', query: 'mushrooms', correct: null, distractors: [F('Cream of mushroom soup, prepared', 1, 'cup', 248, 97, 1.9, 8, 6.4)] },
  { id: 'pasta-only-salad', code: 'ID', query: 'pasta', correct: null, distractors: [F('Pasta salad', 1, 'cup', 204, 360, 6, 40, 20)] },
  { id: 'tea-only-bubble', code: 'ID', query: 'tea', correct: null, distractors: [F('Bubble tea with tapioca pearls', 16, 'fl oz', 473, 350, 2, 70, 7)] },

  // VAR: wrong variant -------------------------------------------------------------------------
  { id: 'skim-vs-whole', code: 'VAR', query: 'skim milk', correct: skimMilk, distractors: [wholeMilk, twoPctMilk], calories: 83 },
  { id: 'whole-vs-skim', code: 'VAR', query: 'whole milk', correct: wholeMilk, distractors: [skimMilk, F('Milk, chocolate, whole', 1, 'cup', 250, 208, 7.9, 26, 8.5)] },
  { id: 'two-percent-vs-whole', code: 'VAR', query: '2% milk', correct: twoPctMilk, distractors: [wholeMilk, onePctMilk] },
  { id: 'one-percent-vs-two', code: 'VAR', query: '1% milk', correct: onePctMilk, distractors: [twoPctMilk] },
  { id: 'nonfat-milk-vs-whole', code: 'VAR', query: 'nonfat milk', correct: skimMilk, distractors: [wholeMilk] },
  { id: 'chocolate-milk-vs-milk', code: 'VAR', query: 'chocolate milk', correct: F('Milk, chocolate, reduced fat', 1, 'cup', 250, 190, 7.5, 30, 4.8), distractors: [wholeMilk, F('Milk chocolate candy bar', 1, 'bar', 44, 235, 3.4, 26, 13)] },
  { id: 'almond-milk-vs-almonds', code: 'VAR', query: 'almond milk', correct: F('Almond milk, unsweetened', 1, 'cup', 240, 30, 1, 1, 2.5), distractors: [F('Almonds', 1, 'oz', 28, 164, 6, 6, 14), wholeMilk] },
  { id: 'unsweetened-almond-vs-sweetened', code: 'VAR', query: 'unsweetened almond milk', correct: F('Almond milk, unsweetened', 1, 'cup', 240, 30, 1, 1, 2.5), distractors: [F('Almond milk, sweetened, vanilla', 1, 'cup', 240, 80, 1, 14, 2.5)] },
  { id: 'oat-milk-vs-oatmeal', code: 'VAR', query: 'oat milk', correct: F('Oat milk, original', 1, 'cup', 240, 120, 3, 16, 5), distractors: [oatmeal, wholeMilk] },
  { id: 'oat-latte-vs-latte', code: 'MOD', query: 'oat milk latte', correct: oatLatte, distractors: [latte, F('Oat milk, original', 1, 'cup', 240, 120, 3, 16, 5)] },
  { id: 'almond-latte-vs-latte', code: 'MOD', query: 'almond milk latte', correct: almondLatte, distractors: [latteLabel] },
  { id: 'decaf-vs-regular', code: 'VAR', query: 'decaf coffee', correct: decaf, distractors: [coffee] },
  { id: 'black-coffee-vs-cream-sugar', code: 'MOD', query: 'black coffee', correct: coffee, distractors: [F('Coffee with cream and sugar', 1, 'cup', 260, 70, 0.8, 9, 3.6)] },
  { id: 'sweet-tea-vs-unsweetened', code: 'VAR', query: 'sweet tea', correct: F('Tea, sweetened', 1, 'cup', 240, 90, 0, 23, 0), distractors: [F('Tea, brewed, unsweetened', 1, 'cup', 237, 2, 0, 0.7, 0)] },
  { id: 'unsweetened-tea-vs-sweet', code: 'VAR', query: 'unsweetened iced tea', correct: F('Tea, iced, unsweetened', 16, 'fl oz', 473, 5, 0, 1, 0), distractors: [F('Tea, iced, sweetened', 16, 'fl oz', 473, 180, 0, 45, 0)] },
  { id: 'light-mayo-vs-mayo', code: 'VAR', query: 'light mayo', correct: F('Mayonnaise, light', 1, 'tbsp', 15, 35, 0.1, 1, 3.5), distractors: [F('Mayonnaise', 1, 'tbsp', 14, 94, 0.1, 0.1, 10.3)] },
  { id: 'mayo-vs-light', code: 'VAR', query: 'mayonnaise', correct: F('Mayonnaise', 1, 'tbsp', 14, 94, 0.1, 0.1, 10.3), distractors: [F('Mayonnaise, light', 1, 'tbsp', 15, 35, 0.1, 1, 3.5), F('Mayonnaise, fat free', 1, 'tbsp', 16, 11, 0, 2, 0.4)] },
  { id: 'greek-yogurt-vs-plain', code: 'VAR', query: 'greek yogurt', correct: F('Yogurt, Greek, plain, nonfat', 1, 'container', 170, 100, 17, 6, 0.7), distractors: [F('Yogurt, plain, whole milk', 1, 'cup', 245, 149, 8.5, 11, 8), F('Yogurt, Greek, strawberry', 1, 'container', 150, 140, 12, 18, 2)] },
  { id: 'vanilla-greek-vs-plain', code: 'VAR', query: 'vanilla greek yogurt', correct: F('Yogurt, Greek, vanilla', 1, 'container', 150, 130, 12, 16, 2), distractors: [F('Yogurt, Greek, plain, nonfat', 1, 'container', 170, 100, 17, 6, 0.7)] },
  { id: 'coke-vs-diet', code: 'VAR', query: 'coke', correct: coke, distractors: [dietCoke, cokeZero], calories: 140 },
  { id: 'diet-coke-vs-coke', code: 'VAR', query: 'diet coke', correct: dietCoke, distractors: [coke], calories: 0 },
  { id: 'coke-zero-vs-coke', code: 'VAR', query: 'coke zero', correct: cokeZero, distractors: [coke] },
  { id: 'pepsi-vs-diet', code: 'VAR', query: 'pepsi', correct: F('Pepsi', 12, 'fl oz', 355, 150, 0, 41, 0), distractors: [F('Diet Pepsi', 12, 'fl oz', 355, 0, 0, 0, 0)] },
  { id: 'diet-pepsi-vs-pepsi', code: 'VAR', query: 'diet pepsi', correct: F('Diet Pepsi', 12, 'fl oz', 355, 0, 0, 0, 0), distractors: [F('Pepsi', 12, 'fl oz', 355, 150, 0, 41, 0)] },
  { id: 'sprite-vs-zero', code: 'VAR', query: 'sprite', correct: F('Sprite', 12, 'fl oz', 355, 140, 0, 38, 0), distractors: [F('Sprite Zero', 12, 'fl oz', 355, 0, 0, 0, 0)] },
  { id: 'red-bull-vs-sugarfree', code: 'VAR', query: 'red bull', correct: F('Red Bull Energy Drink', 8.4, 'fl oz', 250, 110, 0, 28, 0), distractors: [F('Red Bull Sugarfree', 8.4, 'fl oz', 250, 5, 0, 0, 0)] },
  { id: 'sugarfree-red-bull-vs-regular', code: 'VAR', query: 'sugar free red bull', correct: F('Red Bull Sugarfree', 8.4, 'fl oz', 250, 5, 0, 0, 0), distractors: [F('Red Bull Energy Drink', 8.4, 'fl oz', 250, 110, 0, 28, 0)] },
  { id: 'monster-vs-zero-ultra', code: 'VAR', query: 'monster energy', correct: F('Monster Energy', 16, 'fl oz', 473, 210, 0, 54, 0), distractors: [F('Monster Energy Zero Ultra', 16, 'fl oz', 473, 10, 0, 4, 0)] },
  { id: 'light-beer-vs-regular', code: 'VAR', query: 'light beer', correct: F('Beer, light', 12, 'fl oz', 355, 103, 0.9, 5.8, 0), distractors: [F('Beer, regular', 12, 'fl oz', 356, 153, 1.6, 13, 0)] },
  { id: 'beer-vs-light', code: 'VAR', query: 'beer', correct: F('Beer, regular', 12, 'fl oz', 356, 153, 1.6, 13, 0), distractors: [F('Beer, light', 12, 'fl oz', 355, 103, 0.9, 5.8, 0), F('Beer battered fish', 1, 'fillet', 150, 350, 20, 20, 21)] },
  { id: 'turkey-bacon-vs-pork', code: 'VAR', query: 'turkey bacon', correct: turkeyBacon, distractors: [baconCooked] },
  { id: 'veggie-burger-vs-beef', code: 'VAR', query: 'veggie burger', correct: F('Veggie burger patty', 1, 'patty', 71, 124, 11, 10, 4.4), distractors: [F('Hamburger patty, beef, cooked', 1, 'patty', 85, 230, 21, 0, 15)] },
  { id: 'brown-rice-vs-white', code: 'VAR', query: 'brown rice', correct: brownRice, distractors: [whiteRice] },
  { id: 'white-rice-vs-brown', code: 'VAR', query: 'white rice', correct: whiteRice, distractors: [brownRice, whiteRiceRaw] },
  { id: 'whole-wheat-vs-white-bread', code: 'VAR', query: 'whole wheat bread', correct: F('Bread, whole wheat', 1, 'slice', 32, 81, 4, 14, 1.1), distractors: [F('Bread, white', 1, 'slice', 25, 67, 2.3, 13, 0.8)] },
  { id: 'sourdough-vs-white', code: 'VAR', query: 'sourdough bread', correct: F('Bread, sourdough', 1, 'slice', 64, 185, 7.6, 36, 1.2), distractors: [F('Bread, white', 1, 'slice', 25, 67, 2.3, 13, 0.8)] },
  { id: 'dark-chocolate-vs-milk', code: 'VAR', query: 'dark chocolate', correct: F('Chocolate, dark, 70-85% cacao', 1, 'oz', 28, 170, 2.2, 13, 12), distractors: [F('Milk chocolate', 1, 'oz', 28, 150, 2.1, 17, 8.4)] },
  { id: 'lean-93-vs-80', code: 'VAR', query: '93/7 ground beef', correct: groundBeef93, distractors: [groundBeef80] },
  { id: 'lean-80-vs-93', code: 'VAR', query: '80/20 ground beef', correct: groundBeef80, distractors: [groundBeef93] },
  { id: 'ground-turkey-vs-beef', code: 'VAR', query: 'ground turkey', correct: F('Turkey, ground, cooked', 3, 'oz', 85, 173, 23, 0, 8.3), distractors: [groundBeef80] },
  { id: 'chicken-thigh-vs-breast', code: 'VAR', query: 'chicken thigh', correct: chickenThigh, distractors: [chickenBreast] },
  { id: 'chicken-wings-vs-breast', code: 'VAR', query: 'chicken wings', correct: F('Chicken wing, roasted, skin eaten', 1, 'wing', 34, 99, 9, 0, 6.6), distractors: [chickenBreast] },
  { id: 'egg-whites-vs-whole', code: 'VAR', query: 'egg whites', correct: eggWhite, distractors: [egg] },
  { id: 'whole-egg-vs-white', code: 'VAR', query: 'whole egg', correct: egg, distractors: [eggWhite] },
  { id: 'sweet-potato-fries-vs-fries', code: 'VAR', query: 'sweet potato fries', correct: F('Sweet potato fries', 1, 'serving', 113, 300, 2.3, 39, 15), distractors: [F('Sweet potato, baked in skin', 1, 'medium', 114, 103, 2.3, 24, 0.2), F('French fries', 1, 'medium', 117, 365, 4, 48, 17)] },
  { id: 'french-fries-vs-sweet', code: 'VAR', query: 'french fries', correct: F('French fries', 1, 'medium', 117, 365, 4, 48, 17), distractors: [F('Sweet potato fries', 1, 'serving', 113, 300, 2.3, 39, 15)] },
  { id: 'corn-tortilla-vs-flour', code: 'VAR', query: 'corn tortilla', correct: F('Tortillas, corn', 1, 'tortilla', 26, 57, 1.5, 12, 0.7), distractors: [F('Tortillas, flour', 1, 'tortilla', 45, 140, 3.7, 23, 3.6)] },
  { id: 'flour-tortilla-vs-corn', code: 'VAR', query: 'flour tortilla', correct: F('Tortillas, flour', 1, 'tortilla', 45, 140, 3.7, 23, 3.6), distractors: [F('Tortillas, corn', 1, 'tortilla', 26, 57, 1.5, 12, 0.7)] },
  { id: 'low-sodium-soy-vs-regular', code: 'VAR', query: 'low sodium soy sauce', correct: F('Soy sauce, reduced sodium', 1, 'tbsp', 16, 9, 1.3, 1, 0), distractors: [F('Soy sauce', 1, 'tbsp', 16, 9, 1.3, 0.8, 0)] },
  { id: 'cheerios-vs-honey-nut', code: 'VAR', query: 'cheerios', correct: F('Cheerios', 1.5, 'cup', 39, 140, 5, 29, 2.5), distractors: [F('Honey Nut Cheerios', 1, 'cup', 37, 140, 3, 30, 2)] },
  { id: 'honey-nut-vs-cheerios', code: 'VAR', query: 'honey nut cheerios', correct: F('Honey Nut Cheerios', 1, 'cup', 37, 140, 3, 30, 2), distractors: [F('Cheerios', 1.5, 'cup', 39, 140, 5, 29, 2.5)] },
  { id: 'frosted-flakes-vs-corn-flakes', code: 'VAR', query: 'frosted flakes', correct: F('Frosted Flakes', 1, 'cup', 39, 150, 2, 36, 0), distractors: [F('Corn Flakes', 1, 'cup', 28, 100, 2, 24, 0)] },
  { id: 'vanilla-vs-chocolate-ice-cream', code: 'VAR', query: 'vanilla ice cream', correct: F('Ice cream, vanilla', 0.5, 'cup', 66, 137, 2.3, 16, 7.3), distractors: [F('Ice cream, chocolate', 0.5, 'cup', 66, 143, 2.5, 19, 7.3), F('Ice cream sandwich', 1, 'sandwich', 59, 143, 2.6, 22, 5.6)] },
  { id: 'pepperoni-vs-cheese-pizza', code: 'VAR', query: 'pepperoni pizza', correct: F('Pizza, pepperoni, regular crust', 1, 'slice', 111, 313, 13, 36, 13), distractors: [F('Pizza, cheese, regular crust', 1, 'slice', 107, 285, 12, 36, 10)] },
  { id: 'cheese-pizza-vs-pepperoni', code: 'VAR', query: 'cheese pizza', correct: F('Pizza, cheese, regular crust', 1, 'slice', 107, 285, 12, 36, 10), distractors: [F('Pizza, pepperoni, regular crust', 1, 'slice', 111, 313, 13, 36, 13), F('Pizza rolls, pepperoni', 6, 'rolls', 85, 220, 7, 25, 10)] },
  { id: 'coconut-water-vs-milk', code: 'VAR', query: 'coconut water', correct: F('Coconut water', 1, 'cup', 240, 46, 1.7, 9, 0.5), distractors: [F('Coconut milk, canned', 1, 'cup', 226, 445, 4.6, 6.4, 48)] },
  { id: 'coconut-milk-vs-water', code: 'VAR', query: 'coconut milk', correct: F('Coconut milk, canned', 1, 'cup', 226, 445, 4.6, 6.4, 48), distractors: [F('Coconut water', 1, 'cup', 240, 46, 1.7, 9, 0.5)] },
  { id: 'unsweetened-applesauce-vs-sweetened', code: 'VAR', query: 'unsweetened applesauce', correct: F('Applesauce, unsweetened', 0.5, 'cup', 122, 51, 0.2, 14, 0.1), distractors: [F('Applesauce, sweetened', 0.5, 'cup', 128, 98, 0.2, 25, 0.2)] },
  { id: 'caramel-popcorn-vs-plain', code: 'VAR', query: 'air popped popcorn', correct: F('Popcorn, air-popped', 3, 'cups', 24, 93, 3, 19, 1.1), distractors: [F('Popcorn, caramel-coated', 1, 'cup', 35, 152, 1.3, 28, 4.5), F('Popcorn, oil-popped', 3, 'cups', 33, 165, 3, 19, 9)] },
  { id: 'spicy-chicken-sandwich-vs-plain', code: 'VAR', query: 'spicy chicken sandwich', correct: F('Chicken sandwich, spicy, fried', 1, 'sandwich', 200, 550, 28, 48, 26), distractors: [F('Chicken sandwich, grilled', 1, 'sandwich', 200, 380, 32, 40, 9)] },
  { id: 'strawberry-yogurt-vs-plain', code: 'VAR', query: 'strawberry yogurt', correct: F('Yogurt, strawberry, low fat', 1, 'container', 170, 170, 7, 31, 2), distractors: [F('Yogurt, plain, low fat', 1, 'cup', 245, 154, 13, 17, 3.8)] },
  { id: 'cinnamon-raisin-bagel-vs-plain', code: 'VAR', query: 'cinnamon raisin bagel', correct: F('Bagel, cinnamon raisin', 1, 'bagel', 105, 287, 10, 58, 1.8), distractors: [F('Bagel, plain', 1, 'bagel', 105, 277, 11, 55, 1.4)] },
  { id: 'fat-free-yogurt-vs-whole', code: 'VAR', query: 'fat free yogurt', correct: F('Yogurt, plain, nonfat', 1, 'cup', 245, 137, 14, 19, 0.4), distractors: [F('Yogurt, plain, whole milk', 1, 'cup', 245, 149, 8.5, 11, 8)] },
  { id: 'cold-brew-vs-sweet-cream', code: 'MOD', query: 'cold brew', correct: F('Cold brew coffee', 16, 'fl oz', 473, 5, 0.3, 0, 0), distractors: [F('Cold brew with sweet cream', 16, 'fl oz', 473, 110, 1, 14, 5)] },

  // ID: no acceptable variant ------------------------------------------------------------------
  { id: 'skim-only-whole', code: 'VAR', query: 'skim milk', correct: null, distractors: [wholeMilk] },
  { id: 'diet-coke-only-coke', code: 'VAR', query: 'diet coke', correct: null, distractors: [coke] },
  { id: 'coke-zero-only-coke', code: 'VAR', query: 'coke zero', correct: null, distractors: [coke] },
  { id: 'decaf-only-regular', code: 'VAR', query: 'decaf coffee', correct: null, distractors: [coffee] },
  { id: 'brown-rice-only-white', code: 'VAR', query: 'brown rice', correct: null, distractors: [whiteRice] },
  { id: 'light-beer-only-regular', code: 'VAR', query: 'light beer', correct: null, distractors: [F('Beer, regular', 12, 'fl oz', 356, 153, 1.6, 13, 0)] },
  { id: 'turkey-bacon-only-pork', code: 'VAR', query: 'turkey bacon', correct: null, distractors: [baconCooked] },
  { id: 'egg-whites-only-whole', code: 'VAR', query: 'egg whites', correct: null, distractors: [egg] },
  { id: 'oat-latte-only-latte', code: 'MOD', query: 'oat milk latte', correct: null, distractors: [latte] },
  { id: 'lean-93-only-80', code: 'VAR', query: '93/7 ground beef', correct: null, distractors: [groundBeef80] },
  { id: 'almond-milk-only-almonds', code: 'VAR', query: 'almond milk', correct: null, distractors: [F('Almonds', 1, 'oz', 28, 164, 6, 6, 14)] },
  { id: 'two-percent-only-whole', code: 'VAR', query: '2% milk', correct: null, distractors: [wholeMilk] },
  { id: 'light-mayo-only-regular', code: 'VAR', query: 'light mayo', correct: null, distractors: [F('Mayonnaise', 1, 'tbsp', 14, 94, 0.1, 0.1, 10.3)] },
  { id: 'sugarfree-red-bull-only-regular', code: 'VAR', query: 'sugar free red bull', correct: null, distractors: [F('Red Bull Energy Drink', 8.4, 'fl oz', 250, 110, 0, 28, 0)] },
  { id: 'unsweetened-almond-only-sweetened', code: 'VAR', query: 'unsweetened almond milk', correct: null, distractors: [F('Almond milk, sweetened, vanilla', 1, 'cup', 240, 80, 1, 14, 2.5)] },
  { id: 'diet-pepsi-only-pepsi', code: 'VAR', query: 'diet pepsi', correct: null, distractors: [F('Pepsi', 12, 'fl oz', 355, 150, 0, 41, 0)] },
  { id: 'whole-wheat-only-white', code: 'VAR', query: 'whole wheat bread', correct: null, distractors: [F('Bread, white', 1, 'slice', 25, 67, 2.3, 13, 0.8)] },
  { id: 'chicken-thigh-only-breast', code: 'VAR', query: 'chicken thigh', correct: null, distractors: [chickenBreast] },
  { id: 'veggie-burger-only-beef', code: 'VAR', query: 'veggie burger', correct: null, distractors: [F('Hamburger patty, beef, cooked', 1, 'patty', 85, 230, 21, 0, 15)] },
  { id: 'black-coffee-only-cream-sugar', code: 'MOD', query: 'black coffee', correct: null, distractors: [F('Coffee with cream and sugar', 1, 'cup', 260, 70, 0.8, 9, 3.6)] },
  { id: 'sweet-tea-only-unsweetened', code: 'VAR', query: 'sweet tea', correct: null, distractors: [F('Tea, brewed, unsweetened', 1, 'cup', 237, 2, 0, 0.7, 0)] },
  { id: 'unsweetened-tea-only-sweet', code: 'VAR', query: 'unsweetened iced tea', correct: null, distractors: [F('Tea, iced, sweetened', 16, 'fl oz', 473, 180, 0, 45, 0)] },
  { id: 'fat-free-yogurt-only-whole', code: 'VAR', query: 'fat free yogurt', correct: null, distractors: [F('Yogurt, plain, whole milk', 1, 'cup', 245, 149, 8.5, 11, 8)] },
  { id: 'corn-tortilla-only-flour', code: 'VAR', query: 'corn tortilla', correct: null, distractors: [F('Tortillas, flour', 1, 'tortilla', 45, 140, 3.7, 23, 3.6)] },
  { id: 'pepsi-only-diet', code: 'VAR', query: 'pepsi', correct: null, distractors: [F('Diet Pepsi', 12, 'fl oz', 355, 0, 0, 0, 0)] },
  { id: 'coke-only-diet', code: 'VAR', query: 'coke', correct: null, distractors: [dietCoke] },
  { id: 'beer-only-light', code: 'VAR', query: 'beer', correct: null, distractors: [F('Beer, light', 12, 'fl oz', 355, 103, 0.9, 5.8, 0)] },
  { id: 'mayo-only-light', code: 'VAR', query: 'mayonnaise', correct: null, distractors: [F('Mayonnaise, light', 1, 'tbsp', 15, 35, 0.1, 1, 3.5)] },
  { id: 'whole-milk-only-skim', code: 'VAR', query: 'whole milk', correct: null, distractors: [skimMilk] },
  { id: 'cheerios-only-honey-nut', code: 'VAR', query: 'cheerios', correct: null, distractors: [F('Honey Nut Cheerios', 1, 'cup', 37, 140, 3, 30, 2)] },
  { id: 'red-bull-only-sugarfree', code: 'VAR', query: 'red bull', correct: null, distractors: [F('Red Bull Sugarfree', 8.4, 'fl oz', 250, 5, 0, 0, 0)] },

  // PREP: wrong state or preparation -----------------------------------------------------------
  { id: 'cooked-rice-vs-raw', code: 'PREP', query: '1 cup cooked rice', correct: whiteRice, distractors: [whiteRiceRaw], calories: 205 },
  { id: 'cup-rice-vs-raw', code: 'PREP', query: '1 cup rice', correct: whiteRice, distractors: [whiteRiceRaw], calories: 205 },
  { id: 'cup-oatmeal-vs-dry', code: 'PREP', query: '1 cup oatmeal', correct: oatmeal, distractors: [F('Oats, dry, rolled', 1, 'cup', 81, 307, 11, 55, 5.3)], calories: 166 },
  { id: 'dry-oats-vs-cooked', code: 'PREP', query: '1/2 cup dry oats', correct: oatsDry, distractors: [oatmeal], calories: 150 },
  { id: 'cup-quinoa-vs-uncooked', code: 'PREP', query: '1 cup quinoa', correct: F('Quinoa, cooked', 1, 'cup', 185, 222, 8.1, 39, 3.6), distractors: [F('Quinoa, uncooked', 1, 'cup', 170, 626, 24, 109, 10)], calories: 222 },
  { id: 'cup-pasta-vs-dry', code: 'PREP', query: '1 cup pasta', correct: pasta, distractors: [pastaDryCup], calories: 221 },
  { id: 'dry-pasta-vs-cooked', code: 'PREP', query: '2 oz dry pasta', correct: pastaDry, distractors: [F('Pasta, cooked, enriched', 2, 'oz', 56, 88, 3.2, 17, 0.5)], calories: 200 },
  { id: 'grilled-chicken-vs-fried', code: 'PREP', query: 'grilled chicken breast', correct: F('Chicken breast, grilled, skinless', 3, 'oz', 85, 128, 26, 0, 2.7), distractors: [chickenBreastFried] },
  { id: 'baked-salmon-vs-fried', code: 'PREP', query: 'baked salmon', correct: F('Salmon, Atlantic, baked', 3, 'oz', 85, 175, 19, 0, 10.5), distractors: [F('Salmon, breaded, fried', 3, 'oz', 85, 230, 17, 9, 14)] },
  { id: 'scrambled-vs-raw', code: 'PREP', query: 'scrambled eggs', correct: eggScrambled, distractors: [eggRaw, eggFried] },
  { id: 'hard-boiled-vs-fried', code: 'PREP', query: 'hard boiled egg', correct: egg, distractors: [eggFried] },
  { id: 'fried-egg-vs-boiled', code: 'PREP', query: 'fried egg', correct: eggFried, distractors: [egg, eggRoll] },
  { id: 'poached-egg-vs-fried', code: 'PREP', query: 'poached egg', correct: eggPoached, distractors: [eggFried] },
  { id: 'raw-spinach-vs-cooked', code: 'PREP', query: 'raw spinach', correct: F('Spinach, raw', 1, 'cup', 30, 7, 0.9, 1.1, 0.1), distractors: [F('Spinach, cooked, boiled', 1, 'cup', 180, 41, 5.3, 6.8, 0.5)] },
  { id: 'cooked-spinach-vs-raw', code: 'PREP', query: 'cooked spinach', correct: F('Spinach, cooked, boiled', 1, 'cup', 180, 41, 5.3, 6.8, 0.5), distractors: [F('Spinach, raw', 1, 'cup', 30, 7, 0.9, 1.1, 0.1)] },
  { id: 'steamed-broccoli-vs-tempura', code: 'PREP', query: 'steamed broccoli', correct: F('Broccoli, steamed', 1, 'cup', 156, 55, 3.7, 11, 0.6), distractors: [F('Broccoli, tempura, fried', 1, 'cup', 120, 260, 4, 22, 18)] },
  { id: 'mashed-vs-baked-potato', code: 'PREP', query: 'mashed potatoes', correct: F('Potatoes, mashed, with whole milk and butter', 1, 'cup', 210, 237, 3.9, 35, 8.9), distractors: [F('Potato, baked, flesh and skin', 1, 'medium', 173, 161, 4.3, 37, 0.2)] },
  { id: 'baked-potato-vs-fried', code: 'PREP', query: 'baked potato', correct: F('Potato, baked, flesh and skin', 1, 'medium', 173, 161, 4.3, 37, 0.2), distractors: [F('Potatoes, french fried', 1, 'medium', 117, 365, 4, 48, 17)] },
  { id: 'dried-cranberries-vs-raw', code: 'PREP', query: 'dried cranberries', correct: F('Cranberries, dried, sweetened', 0.25, 'cup', 40, 123, 0, 33, 0.5), distractors: [F('Cranberries, raw', 1, 'cup', 100, 46, 0.5, 12, 0.1)] },
  { id: 'dried-mango-vs-raw', code: 'PREP', query: 'dried mango', correct: F('Mango, dried, sweetened', 0.25, 'cup', 40, 128, 1, 31, 0.5), distractors: [F('Mangos, raw', 1, 'cup', 165, 99, 1.4, 25, 0.6)] },
  { id: 'black-beans-cooked-vs-dry', code: 'PREP', query: '1 cup black beans', correct: F('Beans, black, mature seeds, cooked', 1, 'cup', 172, 227, 15, 41, 0.9), distractors: [F('Beans, black, mature seeds, raw', 1, 'cup', 194, 662, 42, 121, 2.8)], calories: 227 },
  { id: 'lentils-cooked-vs-raw', code: 'PREP', query: '1 cup lentils', correct: F('Lentils, mature seeds, cooked', 1, 'cup', 198, 230, 18, 40, 0.8), distractors: [F('Lentils, raw', 1, 'cup', 192, 676, 49, 115, 2.1)], calories: 230 },
  { id: 'chickpeas-cooked-vs-dry', code: 'PREP', query: '1 cup chickpeas', correct: F('Chickpeas, mature seeds, cooked', 1, 'cup', 164, 269, 15, 45, 4.2), distractors: [F('Chickpeas, mature seeds, raw', 1, 'cup', 200, 756, 41, 126, 12)], calories: 269 },
  { id: 'boiled-shrimp-vs-fried', code: 'PREP', query: 'boiled shrimp', correct: F('Shrimp, cooked, boiled', 3, 'oz', 85, 84, 20, 0.2, 0.2), distractors: [F('Shrimp, breaded, fried', 3, 'oz', 85, 206, 18, 10, 10)] },
  { id: 'rotisserie-chicken-vs-fried', code: 'PREP', query: 'rotisserie chicken', correct: F('Chicken, rotisserie, meat and skin', 3, 'oz', 85, 186, 22, 0, 10), distractors: [F('Chicken, fried, breaded, drumstick and thigh', 1, 'piece', 140, 400, 28, 12, 26)] },
  { id: 'smoked-salmon-vs-cooked', code: 'PREP', query: 'smoked salmon', correct: F('Salmon, smoked (lox)', 3, 'oz', 85, 99, 16, 0, 3.7), distractors: [F('Salmon, Atlantic, farmed, cooked', 3, 'oz', 85, 175, 19, 0, 10.5)] },
  { id: 'bacon-cooked-vs-raw', code: 'PREP', query: '2 slices bacon', correct: baconCooked, distractors: [baconRaw], calories: 86 },
  { id: 'ground-beef-cooked-vs-raw', code: 'PREP', query: '3 oz ground beef', correct: groundBeef80, distractors: [groundBeefRaw], calories: 215 },
  { id: 'cooked-rice-only-raw', code: 'PREP', query: '1 cup cooked rice', correct: null, distractors: [whiteRiceRaw] },
  { id: 'cup-rice-only-raw', code: 'PREP', query: '1 cup rice', correct: null, distractors: [whiteRiceRaw] },
  { id: 'oatmeal-only-dry', code: 'PREP', query: '1 cup oatmeal', correct: null, distractors: [F('Oats, dry, rolled', 1, 'cup', 81, 307, 11, 55, 5.3)] },
  { id: 'quinoa-only-uncooked', code: 'PREP', query: '1 cup quinoa', correct: null, distractors: [F('Quinoa, uncooked', 1, 'cup', 170, 626, 24, 109, 10)] },
  { id: 'pasta-only-dry', code: 'PREP', query: '1 cup pasta', correct: null, distractors: [pastaDryCup] },
  { id: 'grilled-only-fried', code: 'PREP', query: 'grilled chicken breast', correct: null, distractors: [chickenBreastFried] },
  { id: 'baked-salmon-only-fried', code: 'PREP', query: 'baked salmon', correct: null, distractors: [F('Salmon, breaded, fried', 3, 'oz', 85, 230, 17, 9, 14)] },
  { id: 'scrambled-only-raw', code: 'PREP', query: 'scrambled eggs', correct: null, distractors: [eggRaw] },
  { id: 'steamed-broccoli-only-tempura', code: 'PREP', query: 'steamed broccoli', correct: null, distractors: [F('Broccoli, tempura, fried', 1, 'cup', 120, 260, 4, 22, 18)] },
  { id: 'baked-potato-only-fried', code: 'PREP', query: 'baked potato', correct: null, distractors: [F('Potatoes, french fried', 1, 'medium', 117, 365, 4, 48, 17)] },
  { id: 'black-beans-only-dry', code: 'PREP', query: '1 cup black beans', correct: null, distractors: [F('Beans, black, mature seeds, raw', 1, 'cup', 194, 662, 42, 121, 2.8)] },
  { id: 'lentils-only-raw', code: 'PREP', query: '1 cup lentils', correct: null, distractors: [F('Lentils, raw', 1, 'cup', 192, 676, 49, 115, 2.1)] },
  { id: 'boiled-shrimp-only-fried', code: 'PREP', query: 'boiled shrimp', correct: null, distractors: [F('Shrimp, breaded, fried', 3, 'oz', 85, 206, 18, 10, 10)] },
  { id: 'dried-cranberries-only-raw', code: 'PREP', query: 'dried cranberries', correct: null, distractors: [F('Cranberries, raw', 1, 'cup', 100, 46, 0.5, 12, 0.1)] },
  { id: 'poached-only-fried', code: 'PREP', query: 'poached egg', correct: null, distractors: [eggFried] },
  { id: 'bacon-only-raw', code: 'PREP', query: '2 slices bacon', correct: null, distractors: [baconRaw] },

  // BRAND: dropped or wrong brand / restaurant ------------------------------------------------
  { id: 'big-mac-vs-hamburger', code: 'BRAND', query: 'big mac', correct: F("McDonald's Big Mac", 1, 'sandwich', 219, 590, 25, 46, 34), distractors: [F('Hamburger, double patty, with condiments', 1, 'sandwich', 226, 540, 30, 40, 27)] },
  { id: 'chipotle-bowl-vs-generic', code: 'BRAND', query: 'chipotle chicken burrito bowl', correct: F('Chipotle Chicken Burrito Bowl', 1, 'bowl', 500, 665, 47, 72, 21), distractors: [F('Burrito bowl, chicken', 1, 'bowl', 450, 560, 35, 60, 18)] },
  { id: 'starbucks-macchiato-vs-generic', code: 'BRAND', query: 'starbucks caramel macchiato', correct: F('Starbucks Caramel Macchiato, grande', 16, 'fl oz', 473, 250, 10, 35, 7), distractors: [F('Caramel macchiato', 12, 'fl oz', 355, 190, 7, 27, 5)] },
  { id: 'chick-fil-a-vs-generic', code: 'BRAND', query: 'chick-fil-a chicken sandwich', correct: F('Chick-fil-A Chicken Sandwich', 1, 'sandwich', 183, 420, 29, 41, 18), distractors: [F('Chicken sandwich, fried', 1, 'sandwich', 182, 515, 24, 39, 29)] },
  { id: 'trader-joes-orange-chicken-vs-generic', code: 'BRAND', query: "trader joe's mandarin orange chicken", correct: F("Trader Joe's Mandarin Orange Chicken", 1, 'cup', 140, 320, 17, 27, 16), distractors: [F('Orange chicken', 1, 'cup', 144, 400, 18, 40, 18)] },
  { id: 'quest-bar-vs-generic', code: 'BRAND', query: 'quest bar', correct: F('Quest Protein Bar, Chocolate Chip Cookie Dough', 1, 'bar', 60, 190, 21, 21, 8), distractors: [F('Protein bar, generic', 1, 'bar', 60, 230, 15, 25, 8)] },
  { id: 'fairlife-vs-milk', code: 'BRAND', query: 'fairlife milk', correct: F('Fairlife 2% Ultra-Filtered Milk', 1, 'cup', 240, 120, 13, 6, 4.5), distractors: [twoPctMilk] },
  { id: 'chobani-vs-generic', code: 'BRAND', query: 'chobani greek yogurt', correct: F('Chobani Greek Yogurt, Plain Nonfat', 1, 'container', 150, 80, 14, 6, 0), distractors: [F('Yogurt, Greek, plain, nonfat', 1, 'container', 170, 100, 17, 6, 0.7)] },
  { id: 'subway-turkey-vs-generic', code: 'BRAND', query: 'subway turkey sub', correct: F('Subway Oven Roasted Turkey Footlong', 1, 'footlong', 440, 560, 40, 92, 8), distractors: [F('Turkey sandwich', 1, 'sandwich', 200, 400, 24, 40, 15)] },
  { id: 'dunkin-vs-krispy-kreme', code: 'BRAND', query: 'dunkin glazed donut', correct: F("Dunkin' Glazed Donut", 1, 'donut', 70, 240, 4, 33, 11), distractors: [F('Krispy Kreme Original Glazed Doughnut', 1, 'doughnut', 49, 190, 3, 22, 11)] },
  { id: 'krispy-kreme-vs-dunkin', code: 'BRAND', query: 'krispy kreme glazed donut', correct: F('Krispy Kreme Original Glazed Doughnut', 1, 'doughnut', 49, 190, 3, 22, 11), distractors: [F("Dunkin' Glazed Donut", 1, 'donut', 70, 240, 4, 33, 11)] },
  { id: 'wendys-frosty-vs-shake', code: 'BRAND', query: "wendy's frosty", correct: F("Wendy's Chocolate Frosty, small", 1, 'small', 227, 350, 9, 56, 9), distractors: [F('Milkshake, chocolate', 16, 'fl oz', 333, 410, 11, 68, 12)] },
  { id: 'panera-soup-vs-generic', code: 'BRAND', query: 'panera broccoli cheddar soup', correct: F('Panera Broccoli Cheddar Soup, cup', 1, 'cup', 227, 230, 9, 15, 15), distractors: [F('Broccoli cheddar soup', 1, 'cup', 240, 300, 10, 18, 21)] },
  { id: 'mcdonalds-fries-vs-burger-king', code: 'BRAND', query: "mcdonald's medium fries", correct: F("McDonald's French Fries, medium", 1, 'medium', 111, 320, 5, 43, 15), distractors: [F('Burger King French Fries, medium', 1, 'medium', 116, 370, 5, 53, 15)] },
  { id: 'lays-vs-pringles', code: 'BRAND', query: "lay's classic chips", correct: F("Lay's Classic Potato Chips", 1, 'oz', 28, 160, 2, 15, 10), distractors: [F('Pringles Original', 1, 'oz', 28, 150, 1, 15, 9)] },
  { id: 'doritos-nacho-vs-cool-ranch', code: 'BRAND', query: 'nacho cheese doritos', correct: F('Doritos Nacho Cheese', 1, 'oz', 28, 150, 2, 18, 8), distractors: [F('Doritos Cool Ranch', 1, 'oz', 28, 150, 2, 18, 8)] },
  { id: 'premier-vs-muscle-milk', code: 'BRAND', query: 'premier protein shake', correct: F('Premier Protein Shake, Chocolate', 11, 'fl oz', 325, 160, 30, 5, 3), distractors: [F('Muscle Milk Protein Shake', 11, 'fl oz', 330, 160, 25, 9, 4.5)] },
  { id: 'rxbar-vs-larabar', code: 'BRAND', query: 'rxbar', correct: F('RXBAR Chocolate Sea Salt', 1, 'bar', 52, 210, 12, 23, 9), distractors: [F('Larabar Peanut Butter Chocolate Chip', 1, 'bar', 45, 210, 5, 23, 12)] },
  { id: 'big-mac-only-generic', code: 'BRAND', query: 'big mac', correct: null, distractors: [F('Hamburger, double patty, with condiments', 1, 'sandwich', 226, 540, 30, 40, 27)] },
  { id: 'chipotle-only-generic', code: 'BRAND', query: 'chipotle chicken burrito bowl', correct: null, distractors: [F('Burrito bowl, chicken', 1, 'bowl', 450, 560, 35, 60, 18)] },
  { id: 'chick-fil-a-only-generic', code: 'BRAND', query: 'chick-fil-a chicken sandwich', correct: null, distractors: [F('Chicken sandwich, fried', 1, 'sandwich', 182, 515, 24, 39, 29)] },
  { id: 'starbucks-only-generic', code: 'BRAND', query: 'starbucks caramel macchiato', correct: null, distractors: [F('Caramel macchiato', 12, 'fl oz', 355, 190, 7, 27, 5)] },
  { id: 'fairlife-only-generic', code: 'BRAND', query: 'fairlife milk', correct: null, distractors: [twoPctMilk] },
  { id: 'dunkin-only-krispy', code: 'BRAND', query: 'dunkin glazed donut', correct: null, distractors: [F('Krispy Kreme Original Glazed Doughnut', 1, 'doughnut', 49, 190, 3, 22, 11)] },

  // DROP / MOD: components lost or added -------------------------------------------------------
  { id: 'chicken-caesar-vs-caesar', code: 'DROP', query: 'chicken caesar salad', correct: F('Chicken Caesar salad', 1, 'bowl', 300, 440, 33, 14, 28), distractors: [F('Caesar salad', 1, 'bowl', 200, 280, 7, 14, 22), F('Chicken Caesar wrap', 1, 'wrap', 250, 610, 34, 48, 31)] },
  { id: 'caesar-vs-chicken-caesar', code: 'MOD', query: 'caesar salad', correct: F('Caesar salad', 1, 'bowl', 200, 280, 7, 14, 22), distractors: [F('Chicken Caesar salad', 1, 'bowl', 300, 440, 33, 14, 28)] },
  { id: 'pbj-vs-peanut-butter', code: 'DROP', query: 'peanut butter and jelly sandwich', correct: F('Peanut butter and jelly sandwich', 1, 'sandwich', 93, 342, 11, 44, 15), distractors: [F('Peanut butter, smooth', 2, 'tbsp', 32, 188, 8, 6, 16)] },
  { id: 'grilled-cheese-vs-cheese', code: 'DROP', query: 'grilled cheese sandwich', correct: F('Grilled cheese sandwich', 1, 'sandwich', 119, 366, 15, 28, 21), distractors: [F('Cheese, cheddar', 1, 'oz', 28, 114, 7, 0.4, 9.4)] },
  { id: 'chicken-noodle-soup-vs-chicken', code: 'DROP', query: 'chicken noodle soup', correct: F('Chicken noodle soup', 1, 'cup', 248, 62, 3.2, 7.4, 2.4), distractors: [F('Chicken, broilers or fryers, meat only, roasted', 3, 'oz', 85, 162, 25, 0, 6.3), F('Noodles, egg, cooked', 1, 'cup', 160, 221, 7.3, 40, 3.3)] },
  { id: 'cheeseburger-vs-hamburger', code: 'DROP', query: 'cheeseburger', correct: F('Cheeseburger, single patty, plain', 1, 'sandwich', 130, 313, 16, 32, 14), distractors: [F('Hamburger, single patty, plain', 1, 'sandwich', 110, 275, 12, 30, 12), F('Double cheeseburger', 1, 'sandwich', 180, 445, 25, 34, 23)] },
  { id: 'double-cheeseburger-vs-single', code: 'DROP', query: 'double cheeseburger', correct: F('Double cheeseburger', 1, 'sandwich', 180, 445, 25, 34, 23), distractors: [F('Cheeseburger, single patty, plain', 1, 'sandwich', 130, 313, 16, 32, 14)] },
  { id: 'hamburger-vs-cheeseburger', code: 'MOD', query: 'hamburger', correct: F('Hamburger, single patty, plain', 1, 'sandwich', 110, 275, 12, 30, 12), distractors: [F('Cheeseburger, single patty, plain', 1, 'sandwich', 130, 313, 16, 32, 14), F('Ham, sliced, regular', 2, 'slices', 56, 91, 9, 2, 4.8)] },
  { id: 'spaghetti-meatballs-vs-spaghetti', code: 'DROP', query: 'spaghetti and meatballs', correct: F('Spaghetti with meatballs and tomato sauce', 1, 'cup', 248, 330, 15, 38, 12), distractors: [F('Spaghetti, cooked, enriched', 1, 'cup', 140, 221, 8.1, 43, 1.3), F('Meatballs, beef', 3, 'meatballs', 85, 240, 14, 6, 17)] },
  { id: 'chili-dog-vs-hot-dog', code: 'DROP', query: 'chili dog', correct: F('Hot dog with chili, on bun', 1, 'sandwich', 114, 296, 14, 31, 13), distractors: [F('Hot dog, plain, on bun', 1, 'sandwich', 98, 242, 10, 18, 14)] },
  { id: 'hot-dog-vs-chili-cheese', code: 'MOD', query: 'hot dog', correct: F('Hot dog, plain, on bun', 1, 'sandwich', 98, 242, 10, 18, 14), distractors: [F('Chili cheese hot dog', 1, 'sandwich', 150, 400, 17, 31, 23), F('Corn dog', 1, 'corn dog', 175, 460, 17, 56, 19)] },
  { id: 'bagel-cream-cheese-vs-bagel', code: 'DROP', query: 'bagel with cream cheese', correct: F('Bagel with cream cheese', 1, 'bagel', 135, 380, 13, 56, 11), distractors: [F('Bagel, plain', 1, 'bagel', 105, 277, 11, 55, 1.4)] },
  { id: 'plain-bagel-vs-cream-cheese', code: 'MOD', query: 'plain bagel', correct: F('Bagel, plain', 1, 'bagel', 105, 277, 11, 55, 1.4), distractors: [F('Bagel with cream cheese', 1, 'bagel', 135, 380, 13, 56, 11)] },
  { id: 'coffee-with-milk-vs-black', code: 'DROP', query: 'coffee with milk', correct: F('Coffee with milk', 1, 'cup', 270, 38, 2, 3, 2), distractors: [coffee] },
  { id: 'salad-no-dressing-vs-ranch', code: 'MOD', query: 'garden salad no dressing', correct: F('Garden salad, without dressing', 1, 'bowl', 150, 30, 2, 6, 0.2), distractors: [F('Garden salad with ranch dressing', 1, 'bowl', 180, 180, 2, 8, 16)] },
  { id: 'fish-tacos-vs-fish-sticks', code: 'ID', query: 'fish tacos', correct: F('Fish tacos', 2, 'tacos', 250, 460, 24, 46, 20), distractors: [F('Fish sticks, frozen, prepared', 6, 'sticks', 114, 290, 13, 25, 15), F('Tacos, beef', 2, 'tacos', 200, 420, 20, 34, 22)] },
  { id: 'chicken-tenders-vs-breast', code: 'ID', query: 'chicken tenders', correct: F('Chicken tenders, breaded, fried', 3, 'pieces', 130, 360, 22, 20, 20), distractors: [chickenBreast] },
  { id: 'chicken-nuggets-vs-breast', code: 'ID', query: 'chicken nuggets', correct: F('Chicken nuggets', 6, 'pieces', 96, 280, 15, 16, 18), distractors: [chickenBreast] },
  { id: 'fish-and-chips-vs-potato-chips', code: 'ID', query: 'fish and chips', correct: F('Fish and chips', 1, 'serving', 350, 840, 32, 80, 44), distractors: [F('Potato chips', 1, 'oz', 28, 152, 2, 15, 10)] },
  { id: 'cheese-omelet-vs-cheese', code: 'DROP', query: 'cheese omelet', correct: F('Omelet, cheese, 2 egg', 1, 'omelet', 130, 300, 19, 2, 24), distractors: [F('Cheese, cheddar', 1, 'oz', 28, 114, 7, 0.4, 9.4), egg] },
  { id: 'breakfast-burrito-vs-bean', code: 'ID', query: 'breakfast burrito', correct: F('Breakfast burrito with egg, cheese and sausage', 1, 'burrito', 220, 520, 22, 40, 30), distractors: [F('Burrito, bean', 1, 'burrito', 220, 450, 15, 64, 14)] },
  { id: 'biscuits-gravy-vs-biscuit', code: 'DROP', query: 'biscuits and gravy', correct: F('Biscuits and sausage gravy', 1, 'serving', 250, 530, 13, 46, 32), distractors: [F('Biscuit, plain', 1, 'biscuit', 60, 212, 4, 27, 10)] },
  { id: 'chicken-waffles-vs-waffle', code: 'DROP', query: 'chicken and waffles', correct: F('Chicken and waffles', 1, 'serving', 350, 900, 45, 80, 44), distractors: [F('Waffle, plain, frozen, toasted', 1, 'waffle', 35, 98, 2.3, 15, 3.3)] },
  { id: 'blt-vs-bacon', code: 'DROP', query: 'blt sandwich', correct: F('BLT sandwich', 1, 'sandwich', 150, 400, 14, 29, 26), distractors: [baconCooked] },
  { id: 'turkey-sandwich-vs-turkey', code: 'DROP', query: 'turkey sandwich', correct: F('Turkey sandwich', 1, 'sandwich', 200, 400, 24, 40, 15), distractors: [F('Turkey breast, roasted', 3, 'oz', 85, 125, 26, 0, 1.8)] },
  { id: 'chicken-caesar-only-caesar', code: 'DROP', query: 'chicken caesar salad', correct: null, distractors: [F('Caesar salad', 1, 'bowl', 200, 280, 7, 14, 22)] },
  { id: 'cheeseburger-only-hamburger', code: 'DROP', query: 'cheeseburger', correct: null, distractors: [F('Hamburger, single patty, plain', 1, 'sandwich', 110, 275, 12, 30, 12)] },
  { id: 'mac-cheese-only-macaroni', code: 'DROP', query: 'mac and cheese', correct: null, distractors: [F('Macaroni, cooked, enriched', 1, 'cup', 140, 221, 8.1, 43, 1.3)] },
  { id: 'pbj-only-peanut-butter', code: 'DROP', query: 'peanut butter and jelly sandwich', correct: null, distractors: [F('Peanut butter, smooth', 2, 'tbsp', 32, 188, 8, 6, 16)] },
  { id: 'caesar-only-chicken-caesar', code: 'MOD', query: 'caesar salad', correct: null, distractors: [F('Chicken Caesar salad', 1, 'bowl', 300, 440, 33, 14, 28)] },
  { id: 'hamburger-only-cheeseburger', code: 'MOD', query: 'hamburger', correct: null, distractors: [F('Cheeseburger, single patty, plain', 1, 'sandwich', 130, 313, 16, 32, 14)] },
  { id: 'coffee-with-milk-only-black', code: 'DROP', query: 'coffee with milk', correct: null, distractors: [coffee] },
  { id: 'spaghetti-meatballs-only-spaghetti', code: 'DROP', query: 'spaghetti and meatballs', correct: null, distractors: [F('Spaghetti, cooked, enriched', 1, 'cup', 140, 221, 8.1, 43, 1.3)] },
  { id: 'chicken-noodle-only-chicken', code: 'DROP', query: 'chicken noodle soup', correct: null, distractors: [F('Chicken, broilers or fryers, meat only, roasted', 3, 'oz', 85, 162, 25, 0, 6.3)] },
  { id: 'plain-bagel-only-cream-cheese', code: 'MOD', query: 'plain bagel', correct: null, distractors: [F('Bagel with cream cheese', 1, 'bagel', 135, 380, 13, 56, 11)] },
  { id: 'hot-dog-only-chili-cheese', code: 'MOD', query: 'hot dog', correct: null, distractors: [F('Chili cheese hot dog', 1, 'sandwich', 150, 400, 17, 31, 23)] },
  { id: 'no-dressing-only-ranch', code: 'MOD', query: 'garden salad no dressing', correct: null, distractors: [F('Garden salad with ranch dressing', 1, 'bowl', 180, 180, 2, 8, 16)] },

  // BASIS: right food, portion math must hold --------------------------------------------------
  { id: 'three-eggs-count', code: 'BASIS', query: '3 eggs', correct: egg, distractors: [], calories: 234 },
  { id: 'half-cup-rice', code: 'BASIS', query: '1/2 cup cooked rice', correct: whiteRice, distractors: [], calories: 102.5 },
  { id: 'two-cups-milk', code: 'BASIS', query: '2 cups skim milk', correct: skimMilk, distractors: [], calories: 166 },
  { id: 'six-oz-chicken', code: 'BASIS', query: '6 oz grilled chicken breast', correct: F('Chicken breast, grilled, skinless', 3, 'oz', 85, 128, 26, 0, 2.7), distractors: [], calories: 256 },
  { id: 'hundred-grams-salmon', code: 'BASIS', query: '100 g baked salmon', correct: F('Salmon, Atlantic, baked', 3, 'oz', 85, 175, 19, 0, 10.5), distractors: [], calories: 205.88 },
  { id: 'two-tbsp-peanut-butter', code: 'BASIS', query: '1 tbsp peanut butter', correct: F('Peanut butter, smooth', 2, 'tbsp', 32, 188, 8, 6, 16), distractors: [], calories: 94 },
  { id: 'two-bananas', code: 'BASIS', query: '2 bananas', correct: banana, distractors: [], calories: 210 },
  { id: 'two-cokes', code: 'BASIS', query: '2 cokes', correct: coke, distractors: [dietCoke], calories: 280 },
  { id: 'four-slices-bacon', code: 'BASIS', query: '4 slices of bacon', correct: baconCooked, distractors: [baconRaw], calories: 172 },
  { id: 'half-avocado', code: 'BASIS', query: 'half an avocado', correct: F('Avocados, raw', 1, 'avocado', 150, 240, 3, 13, 22), distractors: [], calories: 120 },
];
