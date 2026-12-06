// 100 simulated people logging a realistic day in their own words.
// Each meal lists the foods the app should log, with a calorie range that a
// correct record must land in. Ranges are wide on purpose (roughly ±25-35% of
// a standard reference) so they catch wrong foods and 2x portion errors, not
// small differences between databases.
//
// item: [identity regex source, minKcal, maxKcal]
// meal: { text, items, total?: [min, max], clarify?: true, mustAsk?: true, minItems?: n }
// mustAsk: logging without a question is wrong. minItems: fewer logged items is wrong (a collapsed meal).

const f = (pattern, min, max) => [pattern, min, max];

export const simulatedUsers = [
  // ---- Fast food and chains -------------------------------------------------
  { id: 'u001', who: 'college student, short texts', meals: [
    { text: 'big mac and medium fries', items: [f('big mac', 520, 640), f('fries', 280, 400)] },
    { text: 'coke zero', items: [f('coke|coca', 0, 5)] },
    { text: '2 slices of pepperoni pizza', items: [f('pepperoni pizza|pizza', 450, 800)] },
  ] },
  { id: 'u002', who: 'nurse on night shift, typos', meals: [
    { text: 'chik fil a sandwhich and waffle fries', items: [f('chick.?fil.?a|chicken sandwich', 380, 500), f('waffle', 300, 480)] },
    { text: 'large coffee w creamer', items: [f('coffee', 0, 150), f('cream', 0, 120)], total: [15, 150] },
  ] },
  { id: 'u003', who: 'dad, logs for the whole meal', meals: [
    { text: 'taco bell crunchwrap supreme and a crunchy taco', items: [f('crunchwrap', 480, 580), f('crunchy taco|taco', 140, 200)] },
    { text: 'Wendys daves single', items: [f('dave', 540, 650)] },
  ] },
  { id: 'u004', who: 'gym regular, macros-focused', meals: [
    { text: 'chipotle burrito bowl with chicken white rice black beans cheese and mild salsa', items: [f('chicken', 150, 220), f('rice', 180, 240), f('black bean|beans', 110, 150), f('cheese', 90, 120), f('salsa', 15, 40)], total: [560, 760] },
    { text: 'premier protein shake', items: [f('premier|protein shake', 150, 170)] },
  ] },
  { id: 'u005', who: 'teen, all lowercase', meals: [
    { text: '8 count nuggets from chick fil a', items: [f('nugget', 230, 280)] },
    { text: 'medium hot cheetos bag', items: [f('cheeto', 150, 400)] },
  ] },
  { id: 'u006', who: 'commuter, coffee orders', meals: [
    { text: 'grande caramel macchiato', items: [f('caramel macchiato|macchiato', 220, 280)] },
    { text: 'glazed donut from dunkin', items: [f('donut|doughnut', 220, 280)] },
  ] },
  { id: 'u007', who: 'west coast, burgers', meals: [
    { text: 'in n out double double animal style', items: [f('double.?double', 600, 820)] },
    { text: 'small fries', items: [f('fries', 220, 400)] },
  ] },
  { id: 'u008', who: 'mall food court', meals: [
    { text: 'panda express orange chicken and chow mein', items: [f('orange chicken', 550, 570), f('chow mein', 480, 620)] },
  ] },
  { id: 'u009', who: 'costco member', meals: [
    { text: 'costco hot dog and a soda', items: [f('hot dog', 540, 600), f('soda|cola|coke|pepsi', 100, 300)] },
  ] },
  { id: 'u010', who: 'busy parent, sandwich chain', meals: [
    { text: '6 inch turkey sub from subway', items: [f('turkey', 230, 340)] },
    { text: 'bag of lays chips', items: [f('lay|chip', 140, 250)] },
  ] },

  // ---- Breakfast at home ----------------------------------------------------
  { id: 'u011', who: 'retiree, full sentences', meals: [
    { text: 'I had two scrambled eggs and a slice of whole wheat toast', items: [f('egg', 140, 260), f('toast|bread', 65, 130)] },
    { text: 'a cup of black coffee', items: [f('coffee', 0, 10)] },
  ] },
  { id: 'u012', who: 'runner', meals: [
    { text: '1 cup oatmeal with a banana and 2 tbsp peanut butter', items: [f('oatmeal|oats', 140, 190), f('banana', 80, 135), f('peanut butter', 170, 215)] },
  ] },
  { id: 'u013', who: 'office worker', meals: [
    { text: 'bagel with cream cheese', items: [f('bagel', 240, 370), f('cream cheese', 60, 120)] },
  ] },
  { id: 'u014', who: 'weekend brunch', meals: [
    { text: '3 pancakes with syrup and 2 strips of bacon', items: [f('pancake', 250, 600), f('syrup', 50, 220), f('bacon', 70, 120)] },
  ] },
  { id: 'u015', who: 'keto dieter', meals: [
    { text: '3 eggs fried in butter and avocado', items: [f('egg', 210, 330), f('butter|fried egg', 30, 110), f('avocado', 110, 330)] },
    { text: 'string cheese', items: [f('string cheese|mozzarella', 70, 90)] },
  ] },
  { id: 'u016', who: 'student, cereal', meals: [
    { text: 'bowl of cheerios with 2% milk', items: [f('cheerios', 90, 200), f('milk', 60, 140)] },
  ] },
  { id: 'u017', who: 'healthy breakfast', meals: [
    { text: 'greek yogurt with blueberries and granola', items: [f('greek yogurt|yogurt', 80, 200), f('blueberr', 20, 90), f('granola', 100, 300)] },
  ] },
  { id: 'u018', who: 'instant breakfast', meals: [
    { text: 'quaker maple brown sugar oatmeal packet', items: [f('oatmeal|oats', 140, 180)] },
    { text: 'glass of orange juice', items: [f('orange juice', 95, 130)] },
  ] },
  { id: 'u019', who: 'avocado toast fan', meals: [
    { text: 'avocado toast on sourdough', items: [f('avocado', 100, 250), f('sourdough|toast|bread', 80, 200)] },
  ] },
  { id: 'u020', who: 'protein-first', meals: [
    { text: 'cup of egg whites', items: [f('egg white', 110, 140)] },
    { text: 'scoop of whey protein with water', items: [f('whey|protein', 100, 140)] },
  ] },

  // ---- Lunch and dinner at home --------------------------------------------
  { id: 'u021', who: 'meal prepper', meals: [
    { text: '6 oz grilled chicken breast, 1 cup white rice, and a cup of broccoli', items: [f('chicken', 220, 340), f('rice', 180, 245), f('broccoli', 25, 60)] },
  ] },
  { id: 'u022', who: 'pescatarian', meals: [
    { text: 'baked salmon fillet with a sweet potato', items: [f('salmon', 230, 470), f('sweet potato', 90, 200)] },
  ] },
  { id: 'u023', who: 'italian family dinner', meals: [
    { text: 'spaghetti with meat sauce', items: [f('spaghetti|pasta', 150, 700), f('sauce|spaghetti|pasta', 0, 350)], total: [300, 800] },
    { text: 'glass of red wine', items: [f('wine', 110, 140)] },
  ] },
  { id: 'u024', who: 'steak night', meals: [
    { text: '8oz ribeye and a baked potato', items: [f('ribeye|steak', 450, 700), f('potato', 130, 290)] },
  ] },
  { id: 'u025', who: 'taco tuesday', meals: [
    { text: '2 ground beef tacos with cheese and lettuce', items: [f('taco', 300, 560)] },
  ] },
  { id: 'u026', who: 'lean bulk', meals: [
    { text: '4oz 93/7 ground turkey with 1 cup brown rice', items: [f('turkey', 140, 240), f('brown rice|rice', 200, 250)] },
  ] },
  { id: 'u027', who: 'quick lunch', meals: [
    { text: 'turkey sandwich on wheat with mayo', items: [f('turkey', 200, 450), f('mayo|turkey', 0, 110)] },
    { text: 'an apple', items: [f('apple', 70, 125)] },
  ] },
  { id: 'u028', who: 'soup and salad', meals: [
    { text: 'cup of chicken noodle soup and a side salad', items: [f('chicken noodle|soup', 60, 200), f('salad', 10, 150)] },
  ] },
  { id: 'u029', who: 'grill master', meals: [
    { text: 'a cheeseburger and corn on the cob', items: [f('cheeseburger|burger', 280, 700), f('corn', 70, 160)] },
  ] },
  { id: 'u030', who: 'tuna lunch', meals: [
    { text: 'can of tuna in water', items: [f('tuna', 90, 200)] },
    { text: 'handful of baby carrots and 2 tbsp hummus', items: [f('carrot', 15, 60), f('hummus', 45, 90)] },
  ] },

  // ---- Global cuisines ------------------------------------------------------
  { id: 'u031', who: 'indian cuisine', meals: [
    { text: 'chicken tikka masala with garlic naan', items: [f('tikka masala', 250, 600), f('naan', 230, 360)] },
  ] },
  { id: 'u032', who: 'vegetarian, indian home cooking', meals: [
    { text: 'cup of dal and 2 rotis', items: [f('dal|lentil', 150, 280), f('roti|chapati', 140, 260)] },
  ] },
  { id: 'u033', who: 'sushi lover', meals: [
    { text: 'california roll and a spicy tuna roll', items: [f('california', 230, 340), f('spicy tuna|tuna', 260, 340)] },
    { text: 'miso soup', items: [f('miso', 25, 90)] },
  ] },
  { id: 'u034', who: 'vietnamese food', meals: [
    { text: 'large bowl of beef pho', items: [f('pho', 350, 750)] },
  ] },
  { id: 'u035', who: 'mexican home cooking', meals: [
    { text: '3 al pastor street tacos', items: [f('pastor|taco', 300, 650)] },
    { text: 'horchata', items: [f('horchata', 100, 350)] },
  ] },
  { id: 'u036', who: 'mediterranean', meals: [
    { text: 'chicken shawarma plate with rice and hummus', items: [f('shawarma|chicken', 200, 500), f('rice', 150, 400), f('hummus', 50, 200)] },
  ] },
  { id: 'u037', who: 'korean food', meals: [
    { text: 'bibimbap', items: [f('bibimbap', 400, 800)] },
  ] },
  { id: 'u038', who: 'chinese takeout', meals: [
    { text: 'general tsos chicken and pork fried rice', items: [f('general tso', 400, 1100), f('fried rice', 300, 700)] },
  ] },
  { id: 'u039', who: 'thai food', meals: [
    { text: 'chicken pad thai', items: [f('pad thai', 450, 1000)] },
  ] },
  { id: 'u040', who: 'japanese ramen', meals: [
    { text: 'tonkotsu ramen', items: [f('ramen', 450, 1000)] },
  ] },

  // ---- Snacks, packaged and branded ----------------------------------------
  { id: 'u041', who: 'afternoon snacker', meals: [
    { text: 'quest bar', items: [f('quest', 170, 220)] },
    { text: 'handful of almonds', items: [f('almond', 140, 210)] },
  ] },
  { id: 'u042', who: 'sweet tooth', meals: [
    { text: 'snickers bar', items: [f('snickers', 210, 290)] },
    { text: '3 oreos', items: [f('oreo', 140, 180)] },
  ] },
  { id: 'u043', who: 'gamer, energy drinks', meals: [
    { text: 'red bull', items: [f('red bull', 100, 170)] },
    { text: 'sugar free red bull', items: [f('red bull', 0, 20)] },
  ] },
  { id: 'u044', who: 'hiker', meals: [
    { text: 'clif bar', items: [f('clif', 230, 280)] },
    { text: 'kind bar', items: [f('kind', 170, 220)] },
  ] },
  { id: 'u045', who: 'protein snacks', meals: [
    { text: 'rxbar', items: [f('rxbar|rx bar', 190, 220)] },
    { text: 'fairlife core power 26g', items: [f('core power|fairlife', 150, 180)] },
  ] },
  { id: 'u046', who: 'movie night', meals: [
    { text: 'kit kat', items: [f('kit ?kat', 200, 220)] },
    { text: 'small bag of popcorn', items: [f('popcorn', 90, 250)] },
  ] },
  { id: 'u047', who: 'cheap dinner', meals: [
    { text: 'maruchan ramen packet', items: [f('ramen|maruchan', 280, 400)] },
    { text: 'cup noodles', items: [f('cup noodles|noodle', 280, 310)] },
  ] },
  { id: 'u048', who: 'sports drinks', meals: [
    { text: '20 oz gatorade', items: [f('gatorade', 120, 150)] },
  ] },
  { id: 'u049', who: 'soda drinker', meals: [
    { text: 'can of coke', items: [f('coke|coca', 135, 150)] },
    { text: 'diet coke', items: [f('diet coke|coke', 0, 5)] },
  ] },
  { id: 'u050', who: 'dairy snacks', meals: [
    { text: 'cup of 2% cottage cheese', items: [f('cottage cheese', 160, 230)] },
    { text: 'hard boiled egg', items: [f('egg', 65, 85)] },
  ] },

  // ---- Drinks and alcohol ---------------------------------------------------
  { id: 'u051', who: 'happy hour', meals: [
    { text: '2 bud lights', items: [f('bud light', 200, 230)] },
  ] },
  { id: 'u052', who: 'craft beer fan', meals: [
    { text: 'pint of IPA', items: [f('ipa|india pale ale|beer', 180, 320)] },
  ] },
  { id: 'u053', who: 'milk with dinner', meals: [
    { text: 'glass of whole milk', items: [f('whole milk|milk', 140, 165)] },
    { text: 'cup of skim milk', items: [f('skim|nonfat|milk', 80, 95)] },
  ] },
  { id: 'u054', who: 'smoothie person', meals: [
    { text: 'banana strawberry smoothie made with almond milk', items: [f('banana', 70, 135), f('strawberr', 20, 70), f('almond milk', 25, 60)] },
  ] },
  { id: 'u055', who: 'latte drinker', meals: [
    { text: 'oat milk latte', items: [f('latte', 100, 250)] },
  ] },

  // ---- Vegans and vegetarians -----------------------------------------------
  { id: 'u056', who: 'vegan', meals: [
    { text: 'tofu stir fry with mixed vegetables', items: [f('tofu', 100, 400), f('vegetable|veg', 30, 200)] },
  ] },
  { id: 'u057', who: 'vegan lunch', meals: [
    { text: 'black bean burger on a bun', items: [f('black bean|veggie burger|bean burger', 150, 350), f('bun', 100, 220)] },
  ] },
  { id: 'u058', who: 'plant based', meals: [
    { text: 'impossible burger', items: [f('impossible', 230, 650)] },
  ] },
  { id: 'u059', who: 'vegetarian dinner', meals: [
    { text: 'cheese quesadilla', items: [f('quesadilla', 300, 700)] },
  ] },
  { id: 'u060', who: 'grain bowl', meals: [
    { text: 'quinoa bowl with chickpeas and roasted veggies', items: [f('quinoa', 170, 260), f('chickpea', 120, 300), f('veg', 30, 200)] },
  ] },

  // ---- Portions and measures in their own words -----------------------------
  { id: 'u061', who: 'uses fractions', meals: [
    { text: '1/2 cup of rice', items: [f('rice', 90, 125)] },
    { text: '1 1/2 cups of milk', items: [f('milk', 120, 240)] },
  ] },
  { id: 'u062', who: 'uses grams', meals: [
    { text: '200g chicken breast', items: [f('chicken', 280, 360)] },
    { text: '150 grams of white rice cooked', items: [f('rice', 170, 215)] },
  ] },
  { id: 'u063', who: 'uses ounces', meals: [
    { text: '4 oz salmon', items: [f('salmon', 150, 270)] },
  ] },
  { id: 'u064', who: 'counts pieces', meals: [
    { text: '2 bananas', items: [f('banana', 170, 260)] },
    { text: '3 eggs', items: [f('egg', 200, 240)] },
  ] },
  { id: 'u065', who: 'unicode fractions', meals: [
    { text: '½ avocado', items: [f('avocado', 100, 170)] },
  ] },
  { id: 'u066', who: 'lean ratio', meals: [
    { text: '4 oz 80/20 ground beef', items: [f('beef', 220, 340)] },
  ] },
  { id: 'u067', who: 'tablespoons', meals: [
    { text: '1 tbsp olive oil', items: [f('olive oil|oil', 110, 130)] },
    { text: '2 tbsp ranch', items: [f('ranch', 110, 150)] },
  ] },
  { id: 'u068', who: 'slices', meals: [
    { text: '2 slices of white bread', items: [f('bread', 130, 200)] },
    { text: '3 slices of turkey deli meat', items: [f('turkey', 50, 130)] },
  ] },
  { id: 'u069', who: 'scoops', meals: [
    { text: '2 scoops vanilla ice cream', items: [f('ice cream', 200, 360)] },
  ] },
  { id: 'u070', who: 'servings', meals: [
    { text: 'a serving of goldfish crackers', items: [f('goldfish', 130, 150)] },
  ] },

  // ---- Typos and messy phrasing ---------------------------------------------
  { id: 'u071', who: 'heavy typos', meals: [
    { text: 'chiken and rcie', items: [f('chicken', 120, 400), f('rice', 150, 260)] },
  ] },
  { id: 'u072', who: 'voice dictation', meals: [
    { text: 'uh I had like a turkey and cheese sandwich and um a bag of chips', items: [f('sandwich|turkey', 250, 550), f('chip', 140, 250)] },
  ] },
  { id: 'u073', who: 'abbreviations', meals: [
    { text: 'pb&j', items: [f('peanut butter|pb', 300, 450)] },
    { text: 'oj', items: [f('orange juice', 95, 130)] },
  ] },
  { id: 'u074', who: 'emoji user', meals: [
    { text: 'banana 🍌 and coffee ☕', items: [f('banana', 80, 135), f('coffee', 0, 10)] },
  ] },
  { id: 'u075', who: 'all caps', meals: [
    { text: 'GRILLED CHICKEN SALAD', items: [f('chicken', 150, 500), f('salad', 0, 300)] },
  ] },
  { id: 'u076', who: 'misspelled brands', meals: [
    { text: 'mcdonalds mcchicken', items: [f('mcchicken', 380, 420)] },
    { text: 'starbuks pumpkin spice latte grande', items: [f('pumpkin spice|latte', 360, 400)] },
  ] },
  { id: 'u077', who: 'run-on', meals: [
    { text: 'for lunch i had a ham sandwich an apple and a diet coke', items: [f('ham', 250, 450), f('apple', 70, 125), f('diet coke|coke', 0, 5)] },
  ] },
  { id: 'u078', who: 'modifier heavy', meals: [
    { text: 'mcdouble no cheese', items: [f('mcdouble', 300, 400)] },
    { text: 'black coffee no sugar', items: [f('coffee', 0, 10)] },
  ] },
  { id: 'u079', who: 'doubles', meals: [
    { text: 'chipotle chicken bowl with double chicken and guac', items: [f('bowl|chicken', 550, 890), f('guac', 200, 260)] },
  ] },
  { id: 'u080', who: 'vague portions', meals: [
    { text: 'some pasta', clarify: true, items: [f('pasta', 150, 700)] },
    { text: 'a salad', clarify: true, items: [f('salad', 10, 600)] },
  ] },

  // ---- Specific diets and goals ---------------------------------------------
  { id: 'u081', who: 'diabetic, carb aware', meals: [
    { text: 'small apple with 1 tbsp almond butter', items: [f('apple', 50, 95), f('almond butter', 90, 110)] },
  ] },
  { id: 'u082', who: 'bodybuilder cutting', meals: [
    { text: '8 oz chicken breast and 2 cups of green beans', items: [f('chicken', 300, 460), f('green bean', 50, 100)] },
  ] },
  { id: 'u083', who: 'pregnant, snacks', meals: [
    { text: 'peanut butter crackers', items: [f('cracker', 150, 220)] },
    { text: 'glass of chocolate milk', items: [f('chocolate milk', 150, 220)] },
  ] },
  { id: 'u084', who: 'older adult', meals: [
    { text: 'cup of tomato soup and a grilled cheese', items: [f('tomato soup', 70, 200), f('grilled cheese', 290, 500)] },
  ] },
  { id: 'u085', who: 'low carb', meals: [
    { text: 'bunless burger with cheese', items: [f('burger|patty|beef', 250, 450)] },
  ] },
  { id: 'u086', who: 'gluten free', meals: [
    { text: 'gluten free pasta with marinara', items: [f('pasta', 180, 450), f('marinara|sauce', 40, 140)] },
  ] },
  { id: 'u087', who: 'paleo', meals: [
    { text: 'sweet potato and 2 chicken thighs', items: [f('sweet potato', 90, 200), f('thigh', 280, 560)] },
  ] },
  { id: 'u088', who: 'intermittent faster, one big meal', meals: [
    { text: 'large pepperoni pizza, ate half', items: [f('pizza', 900, 1500)] },
  ] },
  { id: 'u089', who: 'teen athlete', meals: [
    { text: 'chocolate milk and a peanut butter sandwich', items: [f('chocolate milk', 150, 220), f('peanut butter', 250, 450)] },
  ] },
  { id: 'u090', who: 'calorie counter', meals: [
    { text: 'rice cake with peanut butter', items: [f('rice cake', 30, 70), f('peanut butter', 90, 200)] },
  ] },

  // ---- Restaurants, sit down -----------------------------------------------
  { id: 'u091', who: 'diner breakfast', meals: [
    { text: 'western omelet with hash browns', items: [f('omelet|omelette', 300, 600), f('hash brown', 150, 400)] },
  ] },
  { id: 'u092', who: 'wings night', meals: [
    { text: '10 buffalo wings with blue cheese', items: [f('wing', 600, 1100), f('blue cheese', 70, 230)] },
  ] },
  { id: 'u093', who: 'steakhouse', meals: [
    { text: 'caesar salad', items: [f('caesar', 150, 500)] },
    { text: 'mashed potatoes', items: [f('mash', 150, 300)] },
  ] },
  { id: 'u094', who: 'bbq', meals: [
    { text: 'pulled pork sandwich and coleslaw', items: [f('pulled pork', 350, 700), f('coleslaw|slaw', 80, 250)] },
  ] },
  { id: 'u095', who: 'seafood', meals: [
    { text: 'fish and chips', items: [f('fish', 300, 900), f('chip|fries', 200, 500)] },
  ] },
  { id: 'u096', who: 'bakery', meals: [
    { text: 'blueberry muffin', items: [f('muffin', 300, 470)] },
    { text: 'croissant', items: [f('croissant', 200, 340)] },
  ] },
  { id: 'u097', who: 'deli', meals: [
    { text: 'everything bagel with lox and cream cheese', items: [f('bagel', 240, 370), f('lox|salmon', 30, 120), f('cream cheese', 60, 120)] },
  ] },
  { id: 'u098', who: 'dessert', meals: [
    { text: 'slice of chocolate cake', items: [f('chocolate cake|cake', 300, 550)] },
    { text: 'scoop of vanilla ice cream', items: [f('ice cream', 120, 180)] },
  ] },
  { id: 'u099', who: 'movie theater', meals: [
    { text: 'medium movie theater popcorn', items: [f('popcorn', 500, 1200)] },
  ] },
  { id: 'u100', who: 'holiday dinner', meals: [
    { text: 'turkey with stuffing and cranberry sauce', items: [f('turkey', 120, 350), f('stuffing', 150, 400), f('cranberry', 80, 220)] },
  ] },

  // ---- Stress-test regressions (2026-12-04) -----------------------------------
  { id: 'u101', who: 'thanksgiving plate, lists everything', meals: [
    { text: 'thanksgiving dinner: turkey, mashed potatoes, gravy, stuffing, cranberry sauce, green bean casserole, sweet potato casserole, a dinner roll with butter, mac and cheese, and a slice of pumpkin pie',
      minItems: 8,
      items: [f('turkey', 100, 450), f('mashed potato', 100, 450), f('gravy', 10, 200), f('stuffing', 120, 550), f('cranberry', 40, 250), f('green bean', 60, 400), f('sweet potato', 120, 600), f('roll', 60, 400), f('butter', 30, 120), f('mac|macaroni', 150, 650), f('pumpkin pie|pie', 180, 500)],
      total: [1600, 4200] },
  ] },
  { id: 'u102', who: 'texts in emoji', meals: [
    { text: '🍕🍕', items: [f('pizza', 450, 800)] },
  ] },
  { id: 'u103', who: 'typo with a minus sign', meals: [
    { text: '-3 eggs', mustAsk: true, items: [f('egg', 150, 260)] },
  ] },
];

export function confidentLabel(item) {
  return (item.confidence_label === 'Verified' || item.confidence_label === 'Matched') && item.review_status !== 'required';
}

// Grade one meal response against what the person ate.
// USDA names read "Rice, fried, with pork" and "Soup, tomato"; also match the spoken order
// ("fried rice", "tomato soup") and hyphenated forms ("cream-cheese"), plus "blue or roquefort cheese".
function searchableName(item) {
  const name = String(item?.food_name ?? '');
  const parts = name.split(',').map((part) => part.trim()).filter(Boolean);
  const spoken = parts.length > 1 ? `${parts[1]} ${parts[0]}` : name;
  return [name, spoken, name.replace(/-/g, ' '), name.replace(/\bblue or roquefort\b/i, 'blue')].join(' | ');
}

export function gradeMeal(meal, response) {
  const items = Array.isArray(response?.meal?.items) ? response.meal.items : [];
  const asked = Boolean(response?.next_state?.pendingClarification) || Boolean(response?.should_ask_clarification);
  const expected = meal.items.map(([pattern, min, max]) => ({ re: new RegExp(pattern, 'i'), pattern, min, max }));
  const issues = [];

  if (asked && items.length === 0) {
    const okToAsk = meal.clarify || meal.mustAsk;
    return { outcome: okToAsk ? 'clarified_ok' : 'asked', issues: okToAsk ? [] : [{ code: 'ASKED', detail: 'asked a question instead of logging' }], items };
  }
  if (meal.mustAsk) {
    return { outcome: 'wrong', issues: [{ code: 'SHOULD_ASK', detail: 'logged without asking about an impossible amount' }], items };
  }
  if (!items.length) {
    return { outcome: 'error', issues: [{ code: 'EMPTY', detail: 'no items logged' }], items };
  }

  // Each expected food is matched to a logged item. Prefer an item not used yet; a combined item
  // ("Chipotle bowl with chicken, rice, beans") may cover several expected foods, and is then checked
  // against the sum of their calorie ranges.
  const coveredBy = new Map();
  for (const exp of expected) {
    let idx = items.findIndex((item, i) => !coveredBy.has(i) && exp.re.test(searchableName(item)));
    if (idx < 0) idx = items.findIndex((item) => exp.re.test(searchableName(item)));
    if (idx < 0) {
      issues.push({ code: 'MISSING', detail: `no item matched /${exp.pattern}/` });
      continue;
    }
    coveredBy.set(idx, [...(coveredBy.get(idx) ?? []), exp]);
  }
  for (const [idx, exps] of coveredBy) {
    const item = items[idx];
    const kcal = Number(item.calories);
    const min = exps.reduce((sum, exp) => sum + exp.min, 0);
    const max = exps.reduce((sum, exp) => sum + exp.max, 0);
    if (!(kcal >= min && kcal <= max)) {
      issues.push({
        code: confidentLabel(item) ? 'PORTION_CONFIDENT' : 'PORTION_REVIEW',
        detail: `${item.food_name}: ${Math.round(kcal)} kcal, expected ${min}-${max} (${item.confidence_label})`,
      });
    }
  }
  items.forEach((item, i) => {
    if (coveredBy.has(i)) return;
    issues.push({
      code: confidentLabel(item) ? 'EXTRA_CONFIDENT' : 'EXTRA_REVIEW',
      detail: `unexpected item ${item.food_name} (${item.confidence_label})`,
    });
  });
  if (meal.total) {
    const total = items.reduce((sum, item) => sum + Number(item.calories || 0), 0);
    if (!(total >= meal.total[0] && total <= meal.total[1])) {
      issues.push({ code: 'TOTAL', detail: `meal total ${Math.round(total)} kcal, expected ${meal.total[0]}-${meal.total[1]}` });
    }
  }

  if (meal.minItems && items.length < meal.minItems) {
    issues.push({ code: 'COLLAPSED', detail: `${items.length} item(s) logged, expected at least ${meal.minItems}` });
  }

  const critical = issues.some((issue) => ['MISSING', 'PORTION_CONFIDENT', 'EXTRA_CONFIDENT', 'COLLAPSED'].includes(issue.code));
  const soft = issues.length > 0;
  const allConfident = items.every(confidentLabel);
  return {
    outcome: critical ? 'wrong' : soft ? 'right_with_review' : allConfident ? 'right_confident' : 'right_labeled_estimate',
    issues,
    items,
  };
}
