import { hasImpossibleMacros as impossibleMacros } from '../../lib/nutrition/trust/macroCheck.ts';

export { impossibleMacros };
export { macroKcal } from '../../lib/nutrition/trust/macroCheck.ts';

// Adversarial real-world queries for Food Search and the chat logger.
//
// These are the kinds of things real people type that the friendly benchmarks missed: candy and
// snack brands whose names overlap restaurants or people (Mike and Ike vs Jersey Mike's), protein
// shakes by exact variant, typos and slang, size words, restaurant plates, clarification
// follow-ups, drinks and sauces.
//
// Food Search case: s(query, want, opts)
//   want: regex source the TOP result's name/brand/restaurant must match.
//   opts.not: regex source no confidently-labeled result may match (the collision we fear).
//   opts.kcal: [min, max] for the top result when its serving is a countable unit (not g/ml/oz).
//   opts.empty: true when an empty result is the right answer (nonsense input).
//
// Chat case: same shape as tests/fixtures/simulated-users.mjs meals, plus
//   turns: [{ text, items, total?, clarify? }] where each later turn is sent with the previous
//   turn's next_state and conversation history, and only the LAST turn is graded.

const s = (q, want, opts = {}) => ({ q, want, ...opts });
const f = (pattern, min, max) => [pattern, min, max];

// ---------------------------------------------------------------------------------------------
// Food Search
// ---------------------------------------------------------------------------------------------
export const searchCases = [
  // ---- Candy whose names overlap restaurants, people or other foods ---------------------------
  s('mike and ikes', 'mike.?(and|&|n).?ike', { not: "jersey mike|mike's hard" }),
  s('Mike and Ike', 'mike.?(and|&|n).?ike', { not: "jersey mike|mike's hard" }),
  s('mike n ike', 'mike.?(and|&|n).?ike', { not: 'jersey mike' }),
  s('mike & ike original fruits', 'mike.?(and|&|n).?ike', { not: 'jersey mike' }),
  s('mikes and ikes candy', 'mike.?(and|&|n).?ike', { not: 'jersey mike' }),
  s('cracker jack', 'cracker ?jack', { not: 'jack in the box|cracker barrel' }),
  s('cracker jacks', 'cracker ?jack', { not: 'jack in the box|cracker barrel' }),
  s('jack in the box tacos', 'jack in the box|taco', { not: 'cracker ?jack' }),
  s('baby ruth', 'baby ruth', { not: "ruth's chris|baby (carrot|spinach|back)" }),
  s('baby ruth bar', 'baby ruth', { not: "ruth's chris" }),
  s('oh henry', 'oh,? henry', { not: 'henry' + "'s" }),
  s('oh henry bar', 'oh,? henry'),
  s('payday', 'pay ?day'),
  s('payday candy bar', 'pay ?day'),
  s('pay day bar', 'pay ?day'),
  s('whoppers malted milk balls', 'whoppers|malted milk', { not: 'burger king|whopper sandwich|whopper with' }),
  s('whopper', 'whopper', {}),
  s('bk whopper', 'whopper', { not: 'malted milk' }),
  s('hot tamales candy', 'hot tamales', { not: '^tamale|pork tamale|chicken tamale' }),
  s('tamales', 'tamale', { not: 'hot tamales' }),
  s('swedish fish', 'swedish fish', { not: 'salmon|cod|tilapia|fish fillet|fish sandwich|filet-o-fish' }),
  s('goldfish crackers', 'goldfish', { not: 'salmon|cod|tilapia|fish fillet|swedish' }),
  s('boston baked beans candy', 'boston baked beans', { not: 'bush|baked beans,? canned' }),
  s('3 musketeers', '(3|three) musketeers'),
  s('milky way', 'milky way'),
  s('snickers', 'snickers'),
  s('snickers bar', 'snickers', { kcal: [200, 300] }),
  s('butterfinger', 'butterfinger'),
  s('almond joy', 'almond joy', { not: '^almonds?$|^almonds?,' }),
  s('mounds bar', 'mounds'),
  s('kit kat', 'kit ?kat'),
  s('twix', 'twix'),
  s('reeses cups', "reese'?s"),
  s("reese's pieces", "reese'?s pieces"),
  s('reeses puffs', "reese'?s puffs", { not: 'peanut butter cup' }),
  s('milk duds', 'milk duds', { not: '^milk,|whole milk|2% milk' }),
  s('junior mints', 'junior mints'),
  s('good and plenty', 'good (and|&|n) plenty'),
  s('sour patch kids', 'sour patch'),
  s('skittles', 'skittles'),
  s('starburst', 'starburst'),
  s('laffy taffy', 'laffy taffy'),
  s('airheads', 'air ?heads'),
  s('nerds rope', 'nerds'),
  s('twizzlers', 'twizzlers'),
  s('red vines', 'red vines', { not: 'wine' }),
  s('lemonheads', 'lemon ?heads', { not: 'lemonade|^lemons?$' }),
  s('jolly rancher', 'jolly rancher', { not: 'ranch dressing|\\branch\\b' }),
  s('tootsie roll', 'tootsie roll', { not: 'egg roll|cinnamon roll|dinner roll|spring roll' }),
  s('tootsie pop', 'tootsie pop', { not: 'popcorn' }),
  s('york peppermint patty', 'york|peppermint patt', { not: 'burger patty|sausage patt' }),
  s('andes mints', 'andes'),
  s('rolo', 'rolo'),
  s('heath bar', 'heath'),
  s('100 grand bar', '100 grand'),
  s('mr goodbar', 'mr\\.? goodbar'),
  s('charleston chew', 'charleston chew'),
  s('sugar daddy', 'sugar daddy'),
  s('bit o honey', "bit.{0,3}o.{0,3}honey", { not: '^honey' }),
  s('m&ms', 'm ?& ?m|m and m'),
  s('peanut m&ms', 'peanut m|m&m.*peanut', { not: '^peanuts?,|peanut butter$' }),
  s('hersheys bar', 'hershey'),
  s('dots candy', 'dots'),
  s('smarties', 'smarties'),
  s('sweet tarts', 'sweet ?tarts', { not: 'pop.?tart' }),
  s('jelly belly', 'jelly belly|jelly beans?'),
  s('ring pop', 'ring pop'),
  s('blow pop', 'blow pop'),
  s('atomic fireball', 'fireball', { not: 'whisk' }),
  s('big league chew', 'big league chew'),
  s('cow tales', 'cow[ -]tales', { not: 'milk|beef' }),
  s('zero bar', 'zero'),
  s('abba zaba', 'abba.?zaba'),
  s('nutter butter', 'nutter butter', { not: '^peanut butter' }),
  s('fun dip', 'fun dip'),
  s('pixy stix', 'pixy stix'),

  // ---- Snack cakes and brands named after people ----------------------------------------------
  s('little debbie zebra cakes', 'zebra'),
  s('oatmeal creme pie', 'oatmeal cre(me|am) pie', { not: '^oatmeal,|cooked oatmeal|rolled oats' }),
  s('swiss rolls', 'swiss roll', { not: 'swiss cheese' }),
  s('honey bun', 'honey bun', { not: 'hamburger bun|hot dog bun' }),
  s('twinkie', 'twinkie'),
  s('ding dongs', 'ding dong'),
  s('ho hos', 'ho.?hos'),
  s('star crunch', 'star crunch'),
  s('famous amos cookies', 'famous amos'),
  s('mrs fields cookie', 'mrs\\.? fields|cookie'),
  s('jimmy dean sausage biscuit', 'jimmy dean|sausage biscuit', { not: "jimmy john" }),
  s('jimmy johns turkey tom', "jimmy john|turkey tom", { not: 'jimmy dean' }),
  s('marie callenders pot pie', 'marie callender|pot pie'),
  s('sara lee bread', 'sara lee|bread'),
  s('bob evans mashed potatoes', 'bob evans|mashed potato'),
  s('orville redenbacher popcorn', 'orville|popcorn'),
  s('newmans own dressing', "newman'?s own|dressing"),
  s('chef boyardee ravioli', 'boyardee|ravioli'),
  s('uncle bens rice', "ben'?s|rice"),
  s('ben and jerrys half baked', "ben (and|&) jerry|half baked"),
  s('dr pepper', 'dr\\.? pepper', { not: 'bell pepper|jalapeno|pepperoni|^peppers?,' }),
  s('mr pibb', 'pibb'),
  s('famous daves ribs', "famous dave|ribs"),
  s('daves killer bread', "dave'?s killer|bread", { not: "dave'?s single|hot chicken" }),
  s('daves hot chicken tender', "dave'?s hot chicken|tender", { not: 'killer bread|single' }),
  s('wendys daves single', "dave'?s.*single", { not: 'killer bread|hot chicken' }),
  s('wendys frosty', 'frosty'),
  s('wendys spicy chicken sandwich', 'spicy chicken'),
  s('little caesars pizza', 'little caesar|pizza', { not: 'caesar salad|caesar dressing' }),
  s('caesar salad', 'caesar salad', { not: 'little caesar' }),
  s('dominos pepperoni pizza', "domino'?s|pepperoni pizza"),
  s('papa johns cheese pizza', "papa john|cheese pizza", { not: 'papa murphy' }),
  s('papa murphys pizza', "papa murphy|pizza", { not: 'papa john' }),
  s('raising canes box combo', "cane'?s|box combo", { not: 'candy cane' }),
  s('canes sauce', "cane'?s sauce", { not: 'candy cane' }),
  s('candy cane', 'candy cane', { not: "raising cane|cane'?s (box|sauce|chicken)" }),
  s('chilis chips and queso', "chili'?s|queso"),
  s('bowl of chili', 'chili', { not: "chili'?s|chili's grill" }),
  s('olive garden breadsticks', 'olive garden|breadstick'),
  s('red lobster biscuits', 'red lobster|biscuit'),
  s('cheesecake factory cheesecake', 'cheesecake'),
  s('cracker barrel pancakes', 'cracker barrel|pancake', { not: 'cracker ?jack' }),
  s('tim hortons double double', 'tim horton|double double', { not: 'in.?n.?out|tim tam' }),
  s('timbits', 'timbit'),
  s('tim tams', 'tim tam', { not: 'tim horton' }),
  s('in n out double double', 'double.?double', { not: 'tim horton' }),
  s('popeyes chicken sandwich', 'popeye'),
  s('steak n shake shake', 'steak.?n.?shake|shake'),
  s('shake shack shackburger', 'shack ?burger|shake shack'),
  s('dairy queen blizzard', 'blizzard'),
  s('mikes hard lemonade', "mike'?s hard", { not: 'jersey mike|mike.?and.?ike' }),
  s('jersey mikes italian sub', "jersey mike|italian", { not: 'mike.?and.?ike|hard lemonade' }),
  s('a&w root beer', 'root beer'),
  s('white castle sliders', 'white castle|slider'),
  s('waffle house waffle', 'waffle'),
  s('dunkaroos', 'dunkaroo', { not: 'dunkin' }),
  s('dunkin glazed donut', 'glazed', { not: 'dunkaroo' }),
  s('krispy kreme original glazed', 'krispy kreme|glazed'),
  s('auntie annes pretzel', "auntie anne|pretzel"),
  s('cinnabon classic roll', 'cinnabon'),
  s('prime hydration drink', 'prime', { not: 'prime rib' }),
  // USDA lists the small end (ribs 10–12) as prime rib and reports separate cooked preparations.
  s('prime rib', 'prime rib|^beef, rib, small end.*cooked, (?:broiled|roasted)', { not: 'hydration|prime drink' }),
  s('general tsos chicken', "general tso|tso'?s"),
  s('cobb salad', 'cobb'),
  s('reuben sandwich', 'reuben'),
  s('sloppy joe', 'sloppy joe'),
  s('eggs benedict', 'benedict'),
  s('fettuccine alfredo', 'alfredo'),
  s('baby carrots', 'carrot', { not: 'baby ruth' }),
  s('baby back ribs', 'rib', { not: 'baby ruth' }),
  s('jack daniels', 'jack daniel|whisk', { not: 'jack in the box|cracker ?jack' }),
  s('jack and coke', 'jack|whisk|coke|cola', { not: 'jack in the box|cracker ?jack' }),
  s('fireball whisky shot', 'fireball|whisk', { not: 'atomic|candy' }),
  s('captain crunch', "cap'?n crunch|captain crunch"),
  s('captain morgan and coke', 'captain morgan|rum'),
  s('pirate booty', "pirate(?:'?s)? booty"),
  s('boom chicka pop', 'boom ?chicka', { not: 'chicken' }),
  s('chicken in a biskit', 'chicken in a biskit|biskit', { not: 'chicken breast|chicken biscuit' }),
  s('teddy grahams', 'teddy graham'),
  s('animal crackers', 'animal cracker'),

  // ---- Protein shakes and bars by exact variant -----------------------------------------------
  s('fairlife core power elite 42g', 'core power elite|42', { kcal: [210, 250] }),
  s('core power elite', 'core power elite', { kcal: [210, 250] }),
  s('fairlife 42g protein shake', 'core power elite|42', { kcal: [210, 250] }),
  s('core power 26g', 'core power', { kcal: [150, 190] }),
  s('fairlife core power chocolate', 'core power'),
  s('fairlife nutrition plan', 'nutrition plan', { kcal: [140, 160] }),
  s('fairlife protein shake 30g', 'fairlife|nutrition plan', { kcal: [140, 170] }),
  s('fairlife milk', 'fairlife', { not: 'core power' }),
  s('premier protein shake', 'premier protein', { kcal: [150, 175] }),
  s('premier protein chocolate', 'premier protein'),
  s('premier protein cafe latte', 'premier protein'),
  s('premier protein bar', 'premier protein'),
  s('muscle milk pro series', 'muscle milk'),
  s('muscle milk genuine chocolate', 'muscle milk'),
  s('ensure max protein', 'ensure', { kcal: [140, 170] }),
  s('ensure original vanilla', 'ensure'),
  s('boost high protein', 'boost'),
  s('quest protein shake', 'quest'),
  s('pure protein shake', 'pure protein'),
  s('owyn protein shake', 'owyn'),
  s('orgain protein shake', 'orgain'),
  s('atkins shake', 'atkins'),
  s('slimfast shake', 'slim ?fast'),
  s('oikos pro shake', 'oikos'),
  s('iconic protein drink', 'iconic'),
  s('quest bar cookies and cream', 'quest', { kcal: [170, 220] }),
  s('quest bar', 'quest', { kcal: [170, 220] }),
  s('pure protein bar', 'pure protein', { kcal: [170, 210] }),
  s('one bar birthday cake', '\\bone\\b'),
  s('barebells protein bar', 'barebells'),
  s('rxbar chocolate sea salt', 'rx ?bar'),
  s('clif bar', 'clif'),
  s('clif builders bar', 'builder'),
  s('kind bar', 'kind'),
  s('built bar', 'built'),
  s('grenade carb killa', 'grenade|carb killa'),
  s('kirkland protein bar', 'kirkland|protein bar'),
  s('think high protein bar', 'think'),
  s('power crunch bar', 'power crunch'),
  s('nature valley granola bar', 'nature valley|granola bar'),
  s('fiber one bar', 'fiber one'),
  s('larabar', 'lara ?bar'),
  s('perfect bar peanut butter', 'perfect bar'),
  s('david protein bar', 'david'),
  s('met rx big 100', 'met.?rx|big 100'),
  s('gold standard whey', 'gold standard|whey'),
  s('optimum nutrition whey scoop', 'whey|optimum'),
  s('ghost whey protein', 'ghost|whey'),
  s('dymatize iso100', 'iso.?100|dymatize'),
  s('casein protein scoop', 'casein'),
  s('protein shake', 'protein'),
  s('protein bar', 'protein bar|bar'),

  // ---- Typos, slang, shorthand -----------------------------------------------------------------
  s('chikfila nugs', 'nugget'),
  s('chick fil a nuggets', 'nugget'),
  s('chickfila sandwhich', 'chick.?fil.?a|chicken sandwich'),
  s('mcdonalds mcchiken', 'mcchicken'),
  s('mcd fries', 'fries'),
  s('big mak', 'big mac'),
  s('quarter pounder w cheese', 'quarter pounder'),
  s('mcflurry oreo', 'mcflurry'),
  s('egg mcmuffin', 'mcmuffin'),
  s('hashbrown mcdonalds', 'hash ?brown'),
  s('starbux pink drink', 'pink drink'),
  s('sbux frapp', 'frappuccino'),
  s('dunkn iced coffee', 'iced coffee'),
  s('chiptole bowl', 'chipotle|bowl'),
  s('chipotle chicken burrito', 'burrito'),
  s('tacobell crunchwrap', 'crunchwrap'),
  s('baja blast', 'baja blast'),
  s('cheez its', 'cheez.?it'),
  s('cheezits', 'cheez.?it'),
  s('doritos nacho cheese', 'dorito'),
  s('cool ranch doritos', 'dorito'),
  s('hot cheetos', 'cheeto'),
  s('flamin hot cheetos', 'cheeto'),
  s('takis', 'taki'),
  s('oreos', 'oreo'),
  s('double stuf oreos', 'oreo'),
  s('poptart', 'pop.?tart'),
  s('pop tarts strawberry', 'pop.?tart'),
  s('eggo waffles', 'eggo|waffle'),
  s('cinnamon toast crunch', 'cinnamon toast'),
  s('froot loops', 'froot loops|fruit loops'),
  s('lucky charms', 'lucky charms'),
  s('honey nut cheerios', 'cheerios'),
  s('frosted flakes', 'frosted flakes'),
  s('raisin bran', 'raisin bran'),
  s('mac n cheese', 'mac(aroni)?.*cheese'),
  s('kraft mac and cheese', 'mac(aroni)?.*cheese'),
  s('maruchan ramen', 'ramen|maruchan'),
  s('cup noodles', 'cup noodle|ramen'),
  s('hot pocket', 'hot pocket'),
  s('lunchables', 'lunchable'),
  s('uncrustables', 'uncrustable'),
  s('gogurt', 'go.?gurt|yogurt'),
  s('string cheese', 'string cheese|mozzarella'),
  s('babybel', 'babybel'),
  s('smartfood popcorn', 'smartfood|popcorn'),
  s('veggie straws', 'veggie straw'),
  s('sun chips', 'sun ?chips'),
  s('fritos', 'frito'),
  s('funyuns', 'funyun'),
  s('chex mix', 'chex mix'),
  s('pringles', 'pringle'),
  s('ruffles', 'ruffle'),
  s('lays classic', "lay'?s|potato chip"),
  s('tostitos scoops', 'tostitos|tortilla chip'),
  s('pb and j', 'peanut butter|pb'),
  s('pbj', 'peanut butter|pb'),
  s('oj', 'orange juice'),
  s('choc milk', 'chocolate milk'),
  s('avo toast', 'avocado toast'),
  s('chkn tenders', 'tender'),
  s('brekfast burito', 'breakfast burrito'),
  s('spagetti', 'spaghetti'),
  s('fettucine alfredo', 'alfredo'),
  s('quesadila', 'quesadilla'),
  s('brocoli', 'broccoli'),
  s('bananna', 'banana'),
  s('yogart', 'yogurt'),
  s('greek yougurt', 'yogurt'),
  s('protien shake', 'protein'),
  s('expresso', 'espresso'),
  s('samon', 'salmon'),
  s('sandwhich', 'sandwich'),

  // ---- Drinks -------------------------------------------------------------------------------
  s('coke zero', 'coke zero|coca.?cola zero', { kcal: [0, 5] }),
  s('diet coke', 'diet coke|coca.?cola', { kcal: [0, 5] }),
  s('mtn dew', 'mountain dew|mtn dew'),
  s('sprite', 'sprite'),
  s('gatorade', 'gatorade'),
  s('celsius', 'celsius'),
  s('monster energy', 'monster'),
  s('red bull', 'red bull'),
  s('bang energy', 'bang'),
  s('ghost energy drink', 'ghost'),
  s('c4 energy drink', 'c4'),
  s('liquid death', 'liquid death|water'),
  s('body armor', 'body ?armor'),
  s('vitamin water', 'vitamin ?water'),
  s('la croix', 'la ?croix|sparkling water'),
  s('olipop', 'olipop'),
  s('poppi', 'poppi'),
  s('kombucha', 'kombucha'),
  s('white claw', 'white claw'),
  s('truly hard seltzer', 'truly|seltzer'),
  s('bud light', 'bud light'),
  s('michelob ultra', 'michelob'),
  s('modelo', 'modelo'),
  s('corona beer', 'corona|beer'),
  s('guinness', 'guinness'),
  s('high noon', 'high noon'),
  s('twisted tea', 'twisted tea'),
  s('glass of red wine', 'wine'),
  s('margarita', 'margarita', { not: 'pizza' }),
  s('margherita pizza', 'margherita|pizza', { not: 'cocktail' }),
  s('horchata', 'horchata'),
  s('boba tea', 'boba|bubble tea|milk tea'),
  s('arizona green tea', 'arizona|green tea'),
  s('snapple', 'snapple'),
  s('capri sun', 'capri sun'),
  s('sunny d', 'sunny d'),
  s('starbucks pink drink', 'pink drink'),
  s('grande caramel macchiato', 'macchiato'),
  s('iced latte oat milk', 'latte'),
  s('chai latte', 'chai'),

  // ---- Sauces and condiments -----------------------------------------------------------------
  s('chick fil a sauce', 'chick.?fil.?a sauce'),
  s('polynesian sauce', 'polynesian'),
  s('big mac sauce', 'big mac sauce|mac sauce|special sauce'),
  s('ranch dressing', 'ranch', { not: 'jolly rancher' }),
  s('hidden valley ranch', 'ranch'),
  s('sriracha', 'sriracha'),
  s('franks red hot', "frank'?s|hot sauce", { not: 'hot dog|frankfurter' }),
  s('buffalo sauce', 'buffalo sauce|wing sauce', { not: 'bison|buffalo wild' }),
  s('sweet baby rays bbq sauce', "sweet baby ray|bbq sauce|barbecue sauce"),
  s('honey mustard', 'honey mustard'),
  s('dukes mayo', "duke'?s|mayo"),
  s('ketchup', 'ketchup'),
  s('soy sauce', 'soy sauce'),
  s('teriyaki sauce', 'teriyaki'),
  s('yum yum sauce', 'yum yum'),
  s('tzatziki', 'tzatziki'),
  s('hummus', 'hummus'),
  s('guac', 'guac'),
  s('queso dip', 'queso'),
  s('pesto', 'pesto'),
  s('raos marinara', "rao'?s|marinara"),
  s('alfredo sauce', 'alfredo'),

  // ---- Generic foods with tricky words -------------------------------------------------------
  s('chicken fingers', 'chicken (finger|tender|strip)', { not: 'lady ?finger' }),
  s('lady fingers', 'lady ?finger', { not: 'chicken' }),
  s('corn dog', 'corn dog'),
  s('buffalo wings', 'wing'),
  s('jerk chicken', 'jerk'),
  s('philly cheesesteak', 'cheesesteak|cheese steak'),
  s('chicken parm', 'parm'),
  s('french toast', 'french toast', { not: 'fries' }),
  s('boston cream donut', 'boston cream'),
  s('kung pao chicken', 'kung pao'),
  s('pad thai', 'pad thai'),
  s('pho', 'pho'),
  s('bibimbap', 'bibimbap'),
  s('shawarma', 'shawarma'),
  s('gyro', 'gyro'),
  s('falafel', 'falafel'),
  s('poke bowl', 'poke'),
  s('spam musubi', 'musubi|spam'),
  s('elote', 'elote|corn'),
  s('churro', 'churro'),
  s('jumbo shrimp', 'shrimp'),
  s('turkey sandwich', 'turkey'),
  s('banana', 'banana', { kcal: [80, 135] }),
  s('large egg', 'egg', { kcal: [60, 90] }),
  s('avocado', 'avocado'),
  s('white rice', 'rice'),
  s('chicken breast', 'chicken breast'),
  s('ground beef 80/20', 'ground beef|beef'),
  s('salmon fillet', 'salmon'),
  s('sweet potato', 'sweet potato'),

  // ---- Added 2026-12-05 (100 more): shared words, sound-alikes, sizes ------------------------
  s('nerds candy', 'nerds', {}),
  s('pop tarts', 'pop.?tart', { not: 'popcorn|tart cherr' }),
  s('popcorn chicken', 'popcorn chicken|chicken', { not: '^popcorn,|kettle corn|microwave popcorn' }),
  s('kettle corn', 'kettle corn|popcorn', { not: 'chicken' }),
  s('hot dog', 'hot ?dog|frankfurter', { not: 'corn dog' }),
  s('sweet corn', 'corn', { not: 'corn dog|kettle corn|candy corn' }),
  s('candy corn', 'candy corn', { not: 'sweet corn|corn dog' }),
  s('rice krispies treat', 'rice krisp', { not: '^rice,|white rice|brown rice' }),
  s('rice krispies cereal', 'rice krisp', {}),
  s('apple jacks', 'apple ?jacks', { not: '^apples?,|apple juice|jack in the box' }),
  s('apple juice', 'apple juice', { not: 'apple ?jacks' }),
  s('fruit loops', 'froot loops|fruit loops', { not: 'fruit cocktail|fruit salad' }),
  s('french toast sticks', 'french toast', { not: 'cinnamon toast crunch' }),
  s('chicken fries burger king', 'chicken fries', { not: 'french fries' }),
  s('waffle fries', 'waffle', { not: 'eggo|waffle cone' }),
  s('blue moon beer', 'blue moon|beer', { not: 'blueberr' }),
  s('blueberry muffin', 'blueberr', { not: 'blue moon' }),
  s('white claw mango', 'white claw|seltzer', { not: 'white castle|mango, raw' }),
  s('mango smoothie', 'mango', { not: 'white claw' }),
  s('red bull sugar free', 'red bull', { not: '^red (pepper|wine|bell)' }),
  s('red bell pepper', 'pepper', { not: 'red bull|dr\\.? pepper' }),
  s('dr pepper zero', 'dr\\.? pepper', { not: 'bell pepper|jalapeno' }),
  s('sprite zero', 'sprite', {}),
  s('arizona iced tea can', 'arizona|tea', {}),
  s('panda express orange chicken', 'orange chicken', { not: '^oranges?,|orange juice' }),
  s('orange juice', 'orange juice', { not: 'orange chicken' }),
  s('chick fil a nuggets 8 count', 'nugget', { not: 'chicken mcnugget' }),
  s('mcnuggets 10 piece', 'mcnugget|nugget', { not: 'chick.?fil' }),
  s('taco bell bean burrito', 'bean burrito|burrito', { not: 'chipotle' }),
  s('chipotle sofritas bowl', 'sofritas|bowl', {}),
  s('chipotle mayo', 'mayo', { not: 'chipotle mexican grill|burrito|bowl' }),
  s('ghost pepper chips', 'ghost pepper|chips', { not: 'ghost protein|ghost energy' }),
  s('starbucks pink drink venti', 'pink drink', {}),
  s('dunkin munchkins', 'munchkin', {}),
  s('sonic cherry limeade', 'limeade|sonic', {}),
  s('culvers butterburger', 'butterburger|culver', { not: 'butterfinger|butter,' }),
  s('five guys little cheeseburger', 'cheeseburger|five guys', {}),

  s('snickers almond', 'snickers', { not: '^almonds?,' }),
  s('reeses pieces', "reese'?s pieces", { not: 'peanut butter cup' }),
  s('reeses big cup', "reese", {}),
  s('peanut butter cups', 'peanut butter cup', { not: '^peanut butter,|peanut butter, smooth' }),
  s('take 5 bar', 'take ?5|take five', {}),
  s('zero bar candy', 'zero', { not: 'coke zero|sprite zero|zero sugar' }),
  s('sprite cranberry', 'sprite', { not: '^cranberr' }),
  s('cranberry juice', 'cranberry', { not: 'sprite' }),
  s('crunch bar', 'crunch', { not: 'captain crunch|cinnamon toast|crunchwrap' }),
  s('crunchwrap supreme', 'crunchwrap', { not: 'crunch bar' }),
  s('cap n crunch', "crunch", { not: 'crunchwrap|crunch bar' }),
  s('honey bunches of oats', 'honey bunches', { not: '^honey,|^oats,' }),
  s('jersey mikes number 13', "jersey mike|italian|sub", { not: 'mike.?(and|&).?ike' }),
  s('mikes hard black cherry', "mike'?s hard", { not: 'jersey mike|mike.?(and|&).?ike' }),
  s('ruffles chips', 'ruffles', {}),
  s('bubly sparkling water', 'bubly|sparkling', { not: 'bubble tea|boba' }),
  s('boba milk tea', 'boba|bubble|milk tea', { not: 'bubly' }),

  s('butter chicken', 'butter chicken|chicken', { not: 'nutter butter|^butter,' }),
  s('tater tots', 'tater tot|potato', {}),
  s('hash brown sonic', 'hash brown|tots|sonic', {}),
  s('sweet and sour chicken', 'sweet and sour|chicken', { not: 'sour patch' }),
  s('chicken pot pie', 'pot pie', { not: 'apple pie|^pie crust' }),
  s('apple pie mcdonalds', 'apple pie|pie', { not: 'pot pie|^apples?,' }),

  // ---- Nonsense: an empty result beats a wrong one -------------------------------------------
  s('asdfgh', '.', { empty: true }),
  s('my homework', '.', { empty: true }),
  s('mike', '.', { empty: true, not: "jersey mike" }),
];

// ---------------------------------------------------------------------------------------------
// Chat logger
// ---------------------------------------------------------------------------------------------
export const chatCases = [
  // ---- Name collisions in chat --------------------------------------------------------------
  { id: 'c001', text: 'had a box of mike and ikes', items: [f('mike.?(and|&|n).?ike', 120, 650)] },
  { id: 'c002', text: 'mike and ikes', items: [f('mike.?(and|&|n).?ike', 100, 650)] },
  { id: 'c003', text: 'a bag of cracker jack', items: [f('cracker ?jack', 100, 260)] },
  { id: 'c004', text: 'baby ruth bar', items: [f('baby ruth', 200, 300)] },
  { id: 'c005', text: 'oh henry bar', items: [f('oh,? henry', 200, 300)] },
  { id: 'c006', text: 'a payday', items: [f('pay ?day', 200, 280)] },
  { id: 'c007', text: 'whopper from burger king', items: [f('whopper', 600, 740)] },
  { id: 'c008', text: 'a small box of whoppers malted milk balls', items: [f('whopper|malted', 90, 260)] },
  { id: 'c009', text: 'handful of swedish fish', items: [f('swedish fish', 60, 250)] },
  { id: 'c010', text: 'goldfish crackers, a snack bag', items: [f('goldfish', 90, 180)] },
  { id: 'c011', text: 'hot tamales candy box', items: [f('hot tamales', 100, 400)] },
  { id: 'c012', text: '2 pork tamales', items: [f('tamale', 300, 700)] },
  { id: 'c013', text: 'little caesars hot n ready 2 slices', items: [f('pizza|little caesar', 450, 650)] },
  { id: 'c014', text: 'side caesar salad', items: [f('caesar', 100, 400)] },
  { id: 'c015', text: 'raising canes 3 finger combo', items: [f("cane'?s|finger|combo|tender", 900, 1400)], total: [900, 1500] },
  { id: 'c016', text: 'candy cane', items: [f('candy cane', 40, 80)] },
  { id: 'c017', text: 'mikes hard lemonade', items: [f("mike'?s hard|lemonade", 200, 260)] },
  { id: 'c018', text: 'jack and coke', items: [f('jack|whisk', 60, 140), f('coke|cola', 80, 160)], total: [150, 280] },
  { id: 'c019', text: 'jack in the box 2 tacos', items: [f('taco', 300, 400)] },
  { id: 'c020', text: 'tim hortons double double medium', items: [f('double double|coffee', 150, 260)] },
  { id: 'c021', text: '2 tim tams', items: [f('tim tam', 170, 220)] },
  { id: 'c022', text: 'wendys frosty small chocolate', items: [f('frosty', 300, 380)] },
  { id: 'c023', text: 'daves killer bread 2 slices', items: [f("dave'?s killer|bread", 200, 280)] },
  { id: 'c024', text: 'reeses puffs with milk', items: [f("reese'?s puffs|cereal", 150, 330), f('milk', 50, 160)], total: [220, 450] },
  { id: 'c025', text: 'a prime hydration', items: [f('prime', 15, 30)] },
  { id: 'c026', text: 'prime rib dinner 12 oz', items: [f('prime rib', 900, 1500)] },
  { id: 'c027', text: 'chilis chips and queso', items: [f("chips|queso", 100, 1400)], total: [700, 1400], allowExtra: true },
  { id: 'c028', text: 'jimmy dean sausage egg and cheese biscuit', items: [f('jimmy dean|biscuit', 350, 500)] },
  { id: 'c029', text: 'dr pepper can', items: [f('dr\\.? pepper', 140, 170)] },
  { id: 'c030', text: 'a twinkie and a ding dong', items: [f('twinkie', 120, 160), f('ding dong', 150, 200)] },

  // ---- Protein shakes and bars --------------------------------------------------------------
  { id: 'c040', text: 'fairlife core power elite 42g', items: [f('core power|fairlife', 210, 250)] },
  { id: 'c041', text: 'the 42 gram fairlife shake', items: [f('core power|fairlife', 210, 250)] },
  { id: 'c042', text: 'fairlife core power 26g chocolate', items: [f('core power|fairlife', 150, 190)] },
  { id: 'c043', text: 'premier protein shake', items: [f('premier', 150, 175)] },
  { id: 'c044', text: '2 premier protein shakes', items: [f('premier', 300, 350)] },
  { id: 'c045', text: 'muscle milk', items: [f('muscle milk', 140, 300)] },
  { id: 'c046', text: 'quest bar cookies and cream', items: [f('quest', 170, 220)] },
  { id: 'c047', text: 'pure protein bar', items: [f('pure protein', 170, 210)] },
  { id: 'c048', text: 'barebells cookies and caramel', items: [f('barebells', 180, 220)] },
  { id: 'c049', text: 'rxbar', items: [f('rx', 190, 230)] },
  { id: 'c050', text: 'clif builders bar', items: [f('builder|clif', 260, 300)] },
  { id: 'c051', text: 'scoop of gold standard whey in water', items: [f('whey|gold standard', 110, 140)] },
  { id: 'c052', text: '2 scoops of whey with almond milk', items: [f('whey', 220, 280), f('almond', 25, 70)], total: [250, 350] },
  { id: 'c053', text: 'ensure max protein', items: [f('ensure', 140, 170)] },
  { id: 'c054', text: 'kind bar dark chocolate nuts and sea salt', items: [f('kind', 170, 210)] },
  { id: 'c055', text: 'david protein bar', items: [f('david', 140, 170)] },

  // ---- Size words ---------------------------------------------------------------------------
  { id: 'c060', text: 'big plate of spaghetti and meatballs', items: [f('spaghetti|meatball', 400, 1600)], total: [800, 1600], allowExtra: true },
  { id: 'c061', text: 'small bowl of cereal with milk', items: [f('cereal', 80, 250), f('milk', 40, 130)], total: [130, 330] },
  { id: 'c062', text: 'huge burrito from a taqueria', items: [f('burrito', 900, 1700)] },
  { id: 'c063', text: 'half a chipotle chicken burrito', items: [f('burrito', 400, 700)] },
  { id: 'c064', text: 'double cheeseburger', items: [f('cheeseburger', 400, 800)] },
  { id: 'c065', text: 'a lot of popcorn', items: [f('popcorn', 250, 1100)] },
  { id: 'c066', text: 'a tiny piece of cake', items: [f('cake', 80, 250)] },
  { id: 'c067', text: 'large fries from mcdonalds', items: [f('fries', 440, 520)] },
  { id: 'c068', text: 'small fries from mcdonalds', items: [f('fries', 200, 260)] },
  { id: 'c069', text: 'a large pizza by myself', items: [f('pizza', 1800, 3200)] },
  { id: 'c070', text: 'a big bowl of mac and cheese', items: [f('mac', 500, 1100)] },
  { id: 'c071', text: 'a few chips', items: [f('chip', 30, 160)] },
  { id: 'c072', text: 'massive steak like 16 oz ribeye', items: [f('ribeye|steak', 1000, 1500)] },
  { id: 'c073', text: 'a giant cookie', items: [f('cookie', 250, 600)] },
  { id: 'c074', text: 'extra large pad thai', items: [f('pad thai', 900, 1700)] },
  { id: 'c075', text: 'half a bagel with cream cheese', items: [f('bagel', 120, 180), f('cream cheese', 40, 110)], total: [150, 300] },
  { id: 'c076', text: 'a heaping plate of fried rice', items: [f('fried rice', 600, 1200)] },
  { id: 'c077', text: 'a sliver of pie', items: [f('pie', 80, 250)] },
  { id: 'c078', text: 'two big scoops of ice cream', items: [f('ice cream', 250, 600)] },
  { id: 'c079', text: 'a mini snickers', items: [f('snickers', 35, 50)] },
  { id: 'c080', text: 'king size snickers', items: [f('snickers', 400, 480)] },
  { id: 'c081', text: 'a venti frappuccino', items: [f('frappuccino', 350, 600)] },
  { id: 'c082', text: 'a jumbo hot dog', items: [f('hot dog', 280, 600)] },
  { id: 'c083', text: 'a full rack of ribs', items: [f('rib', 1200, 2500)] },
  { id: 'c084', text: 'quarter of a watermelon', items: [f('watermelon', 300, 900)] },

  // ---- Restaurant plates --------------------------------------------------------------------
  { id: 'c090', text: 'chicken fajitas from my local mexican place', items: [f('fajita', 700, 1700)] },
  { id: 'c091', text: 'combo plate at a mexican restaurant with an enchilada a taco rice and beans', items: [f('enchilada', 200, 500), f('taco', 150, 350), f('rice', 150, 400), f('bean', 120, 400)], total: [800, 1600] },
  { id: 'c092', text: 'chicken alfredo at olive garden', items: [f('alfredo', 1100, 1700)] },
  { id: 'c093', text: 'general tsos chicken from the chinese place', items: [f("tso", 800, 1600)] },
  // Panda Express lists 560 kcal for the standard entree and 610 for the full fried rice side.
  { id: 'c094', text: 'orange chicken plate with fried rice from panda', items: [f('orange chicken', 550, 570), f('fried rice', 600, 620)] },
  { id: 'c095', text: 'pho from a vietnamese restaurant', items: [f('pho', 350, 900)] },
  { id: 'c096', text: 'gyro platter', items: [f('gyro|platter', 700, 1400)] },
  { id: 'c097', text: 'fish and chips at a pub', items: [f('fish', 400, 1100), f('chip|fries', 300, 700)], total: [800, 1600] },
  { id: 'c098', text: 'country fried steak with mashed potatoes and gravy at cracker barrel', items: [f('steak', 400, 1000), f('mash|potato', 150, 450)], total: [600, 1500], allowExtra: true },
  { id: 'c099', text: 'big breakfast platter at ihop', items: [f('platter|breakfast|pancake|egg', 800, 1500)], total: [800, 1600] },
  { id: 'c100', text: 'sushi dinner 3 rolls', items: [f('roll|sushi', 750, 1300)], total: [750, 1300] },
  { id: 'c101', text: 'philly cheesesteak from a sub shop', items: [f('cheesesteak|cheese steak', 600, 1200)] },
  { id: 'c102', text: 'carne asada burrito', items: [f('burrito', 700, 1300)] },
  { id: 'c103', text: 'texas roadhouse 6oz sirloin with a loaded baked potato', items: [f('sirloin|steak', 230, 400), f('potato', 300, 650)] },
  { id: 'c104', text: 'cheesecake factory chicken madeira', items: [f('madeira|chicken', 900, 1500)] },

  // ---- Typos and slang ----------------------------------------------------------------------
  { id: 'c110', text: 'chikfila nugs 12 count', items: [f('nugget', 360, 420)] },
  { id: 'c111', text: 'mcd big mak meal', items: [f('big mac', 520, 640)], allowExtra: true },
  { id: 'c112', text: 'starbux grande pink drink', items: [f('pink drink', 120, 160)] },
  { id: 'c113', text: 'had like 3 slices of za', items: [f('pizza', 600, 1100)] },
  { id: 'c114', text: 'pbj on white', items: [f('peanut butter|pb', 90, 450)], total: [300, 450], allowExtra: true },
  { id: 'c115', text: 'avo toast w an egg', items: [f('avocado|toast', 200, 400), f('egg', 60, 100)], total: [250, 480] },
  { id: 'c116', text: 'brekfast burito w bacon', items: [f('burrito', 400, 800)] },
  { id: 'c117', text: 'ate some samon and brocoli', items: [f('salmon', 200, 500), f('broccoli', 20, 120)] },
  { id: 'c118', text: 'cup of yogart', items: [f('yogurt', 120, 260)] },
  { id: 'c119', text: 'a bananna', items: [f('banana', 80, 135)] },
  { id: 'c120', text: 'cheezits', items: [f('cheez', 120, 180)] },

  // ---- Drinks and sauces --------------------------------------------------------------------
  { id: 'c130', text: '2 bud lights', items: [f('bud light', 200, 220)] },
  { id: 'c131', text: 'white claw', items: [f('white claw', 95, 105)] },
  { id: 'c132', text: 'margarita on the rocks', items: [f('margarita', 150, 400)] },
  { id: 'c133', text: 'large sweet tea from mcdonalds', items: [f('tea', 150, 300)] },
  { id: 'c134', text: 'celsius', items: [f('celsius', 0, 15)] },
  { id: 'c135', text: 'monster energy', items: [f('monster', 190, 240)] },
  { id: 'c136', text: 'monster zero ultra', items: [f('monster', 0, 15)] },
  { id: 'c137', text: 'side of ranch', items: [f('ranch', 100, 300)] },
  { id: 'c138', text: 'chick fil a sauce packet', items: [f('sauce', 120, 150)] },
  { id: 'c139', text: 'tbsp of mayo', items: [f('mayo', 90, 105)] },
  { id: 'c140', text: 'boba milk tea', items: [f('boba|milk tea|bubble', 250, 550)] },
  { id: 'c141', text: 'glass of red wine', items: [f('wine', 110, 160)] },
  { id: 'c142', text: 'shot of fireball', items: [f('fireball|whisk', 90, 120)] },
  { id: 'c143', text: 'horchata', items: [f('horchata', 150, 400)] },

  // ---- Clarification follow-ups and corrections (multi-turn) ------------------------------
  { id: 'c150', turns: [
    { text: 'fairlife shake' },
    { text: 'no the 42 gram one', items: [f('core power|fairlife|42', 210, 250)] },
  ] },
  { id: 'c151', turns: [
    { text: 'chicken fajitas from my local mexican place' },
    { text: 'it was a pretty big plate', items: [f('fajita', 900, 1800)] },
  ] },
  { id: 'c152', turns: [
    { text: 'a protein bar' },
    { text: 'quest cookies and cream', items: [f('quest', 170, 220)] },
  ] },
  { id: 'c153', turns: [
    { text: 'mike and ikes' },
    { text: 'the theater box', items: [f('mike.?(and|&|n).?ike', 380, 650)] },
  ] },
  { id: 'c154', turns: [
    { text: 'a bag of chips' },
    { text: 'small bag of nacho cheese doritos', items: [f('dorito', 140, 260)] },
  ] },
  { id: 'c155', turns: [
    { text: '3 scrambled eggs' },
    { text: 'actually it was 2', items: [f('egg', 140, 230)] },
  ] },
  { id: 'c156', turns: [
    { text: 'burrito' },
    { text: 'it was huge, from chipotle, chicken', items: [f('burrito', 900, 1400)] },
  ] },
  { id: 'c157', turns: [
    { text: 'pizza' },
    { text: '2 slices of large pepperoni from dominos', items: [f('pizza|pepperoni', 500, 700)] },
  ] },
  { id: 'c158', turns: [
    { text: 'premier protein' },
    { text: 'the chocolate shake', items: [f('premier', 150, 175)] },
  ] },
  { id: 'c159', turns: [
    { text: 'coffee' },
    { text: 'with oat milk and 2 sugars', items: [f('coffee', 0, 150)], total: [40, 200], allowExtra: true },
  ] },
  { id: 'c160', turns: [
    { text: 'chipotle bowl with chicken rice and beans' },
    { text: 'make it double chicken', items: [f('chicken', 300, 440)], allowExtra: true },
  ] },
  { id: 'c161', turns: [
    { text: 'a big mac' },
    { text: 'make that two', items: [f('big mac', 1040, 1280)] },
  ] },
  { id: 'c162', turns: [
    { text: 'pasta' },
    { text: 'about 2 cups with meat sauce', items: [f('pasta|spaghetti', 300, 900)], total: [450, 1000], allowExtra: true },
  ] },
  { id: 'c163', turns: [
    { text: 'sushi' },
    { text: '8 pieces of california roll', items: [f('california', 200, 400)] },
  ] },
  { id: 'c164', turns: [
    { text: 'core power' },
    { text: 'the elite one', items: [f('core power|fairlife', 210, 250)] },
  ] },
  { id: 'c165', turns: [
    { text: 'large fries' },
    { text: 'it was a small actually', items: [f('fries', 200, 320)] },
  ] },
  // ---- Added 2026-12-05 (100 more): sizes, counts, fractions, corrections, dishes ------------
  { id: 'c200', text: 'medium fries from mcdonalds', items: [f('fries', 280, 380)] },
  { id: 'c201', text: 'a kids fries from mcdonalds', items: [f('fries', 90, 240)] },
  { id: 'c202', text: '10 piece mcnuggets', items: [f('nugget', 380, 480)] },
  { id: 'c203', text: '4 piece chicken nuggets from mcdonalds', items: [f('nugget', 140, 210)] },
  { id: 'c204', text: '12 count chick fil a nuggets', items: [f('nugget', 340, 440)] },
  { id: 'c205', text: 'half a footlong subway turkey', items: [f('turkey|sub', 220, 380)] },
  { id: 'c206', text: 'a footlong subway turkey sub', items: [f('turkey|sub', 450, 760)] },
  { id: 'c207', text: 'quarter of a large pizza', items: [f('pizza', 500, 900)] },
  { id: 'c208', text: '3 slices of pepperoni pizza', items: [f('pizza', 700, 1100)] },
  { id: 'c209', text: 'half a bag of hot cheetos', items: [f('cheetos', 300, 900)] },
  { id: 'c210', text: 'a third of a rotisserie chicken', items: [f('chicken', 350, 700)] },
  { id: 'c211', text: 'two thirds cup of oatmeal', items: [f('oat', 90, 220)] },
  { id: 'c212', text: '2 cups of cooked rice', items: [f('rice', 360, 500)] },
  { id: 'c213', text: '8 oz glass of orange juice', items: [f('orange juice', 90, 130)] },
  { id: 'c214', text: '16 oz cold brew black', items: [f('cold brew|coffee', 0, 25)] },
  { id: 'c215', text: 'a 12 oz ribeye', items: [f('ribeye|rib eye|steak', 750, 1100)] },
  { id: 'c216', text: '3 eggs scrambled', items: [f('egg', 200, 330)] },
  { id: 'c217', text: '6 chicken wings', items: [f('wing', 450, 800)] },
  { id: 'c218', text: 'a dozen oysters', items: [f('oyster', 100, 300)] },
  { id: 'c219', text: '2 krispy kreme glazed donuts', items: [f('glazed|donut|doughnut', 360, 420)] },
  { id: 'c220', text: 'a grande caramel macchiato', items: [f('macchiato', 220, 280)] },
  { id: 'c221', text: 'tall latte with skim milk', items: [f('latte', 80, 130)] },
  { id: 'c222', text: 'small wendys chili', items: [f('chili', 200, 290)] },
  { id: 'c223', text: 'small sweet tea from mcdonalds', items: [f('tea', 80, 200)] },
  { id: 'c224', text: 'a mini kit kat', items: [f('kit ?kat', 35, 80)] },
  { id: 'c225', text: 'fun size twix', items: [f('twix', 40, 110)] },
  { id: 'c226', text: 'king size reeses', items: [f("reese", 350, 450)] },
  { id: 'c227', text: 'a cup of 2% milk', items: [f('milk', 110, 135)] },
  { id: 'c228', text: 'nonfat greek yogurt cup', items: [f('yogurt', 80, 140)] },
  { id: 'c229', text: 'whole milk latte grande', items: [f('latte', 200, 280)] },
  { id: 'c230', text: 'grilled chicken sandwich from chick fil a', items: [f('grilled|chicken', 330, 440)] },
  { id: 'c231', text: 'spicy chicken sandwich from chick fil a', items: [f('spicy|chicken', 410, 500)] },
  { id: 'c232', text: 'corn dog', items: [f('corn ?dog', 200, 380)] },
  { id: 'c233', text: 'popcorn chicken from kfc', items: [f('popcorn|chicken', 250, 650)] },
  { id: 'c234', text: 'candy corn handful', items: [f('candy corn', 70, 250)] },
  { id: 'c235', turns: [
    { text: 'a medium coke' },
    { text: 'make it a large', items: [f('coke|cola', 250, 400)] },
  ] },
  { id: 'c236', turns: [
    { text: '2 tacos from taco bell' },
    { text: 'actually 3', items: [f('taco', 480, 600)] },
  ] },
  { id: 'c237', turns: [
    { text: 'a venti latte' },
    { text: 'no a tall', items: [f('latte', 120, 220)] },
  ] },
  { id: 'c238', turns: [
    { text: 'chicken breast' },
    { text: 'it was fried', items: [f('chicken', 250, 650)] },
  ] },
  { id: 'c239', turns: [
    { text: 'a chocolate protein shake' },
    { text: 'it was a premier protein', items: [f('premier', 150, 175)] },
  ] },
];

// ---------------------------------------------------------------------------------------------
// Graders
// ---------------------------------------------------------------------------------------------
const countableUnit = (unit) => !/^(g|gram|grams|ml|milliliter|oz|ounce|ounces|fl oz|100 ?g|lb|kg|cup|cups|tbsp|tsp)$/i.test(String(unit ?? '').trim());

function confidentResult(result) {
  return /\bverified$/i.test(result.sourceLabel ?? '') || (!result.estimated && !result.needsReview && result.sourceLabel !== 'Estimated');
}

function honestlyUncertain(result) {
  return /^(?:estimated|needs review)$/i.test(result.sourceLabel ?? '') && (result.estimated === true || result.needsReview === true);
}

const searchReleaseFailures = new Set(['FALSE_CONFIDENT', 'IMPOSSIBLE_MACROS', 'NONSENSE_MATCH', 'WRONG_CONFIDENT', 'KCAL_CONFIDENT', 'LABEL', 'WRONG_TOP_BADGED', 'FUZZY_IDENTITY']);

function emptySearchIssue(debug) {
  if (!debug) return { code: 'EMPTY', detail: 'no results; preview diagnostics unavailable' };
  if (debug.normalized === false) return { code: 'EMPTY_NORMALIZATION', detail: 'no searchable identity' };
  if (debug.mergedCandidateCount > 0) return { code: 'EMPTY_ALL_GATED', detail: 'no eligible candidates remained' };
  const failed = debug.providers?.filter((provider) => provider.outcome === 'failed') ?? [];
  if (failed.length) return {
    code: 'EMPTY_PROVIDER_FAILED',
    detail: failed.map(({ provider, httpStatus }) => httpStatus ? `${provider} (${httpStatus})` : provider).join(', '),
  };
  return { code: 'EMPTY_NO_CANDIDATES', detail: 'no provider returned any candidates' };
}

export function hasSearchReleaseFailure(grade) {
  return grade.issues.some(({ code }) => searchReleaseFailures.has(code));
}

function words(text) {
  return String(text ?? '').toLowerCase().replace(/['’]/g, '').split(/[^a-z0-9]+/).filter(Boolean);
}

function oneEditApart(left, right) {
  if (left === right || Math.abs(left.length - right.length) > 1) return false;
  let i = 0;
  let j = 0;
  let edits = 0;
  while (i < left.length && j < right.length) {
    if (left[i] === right[j]) { i += 1; j += 1; continue; }
    edits += 1;
    if (edits > 1) return false;
    if (left.length > right.length) i += 1;
    else if (right.length > left.length) j += 1;
    else { i += 1; j += 1; }
  }
  return edits + (left.length - i) + (right.length - j) <= 1;
}

/**
 * A wrong top result whose only link to a typed word is a one-letter change ("elote" -> Elite,
 * "kind" -> King). Plurals don't count.
 */
export function fuzzyIdentityCrossing(query, recordText) {
  const typed = words(query);
  const record = words(recordText);
  for (const word of typed) {
    if (word.length < 4 || record.includes(word)) continue;
    const near = record.find((token) => token.length >= 4 && oneEditApart(word, token)
      && token !== `${word}s` && word !== `${token}s`);
    if (near) return { typed: word, record: near };
  }
  return null;
}

function resultText(result) {
  return `${result.name ?? ''} ${result.brand ?? ''} ${result.restaurant ?? ''}`;
}

export function gradeSearch(testCase, response) {
  const results = Array.isArray(response?.results) ? response.results : [];
  const issues = [];
  const want = new RegExp(testCase.want, 'i');
  const not = testCase.not ? new RegExp(testCase.not, 'i') : null;

  for (const result of results) {
    if (/\bverified$/i.test(result.sourceLabel ?? '') && (result.estimated || result.needsReview)) {
      issues.push({ code: 'LABEL', detail: result.name + ' is marked for review but still displays a verified badge' });
    }
    if (not && confidentResult(result) && not.test(resultText(result))) {
      issues.push({ code: 'FALSE_CONFIDENT', detail: `${result.name} (${result.sourceLabel})` });
    }
    const fiber = Array.isArray(result.items) && result.items.length
      ? result.items.reduce((sum, item) => sum + (Number(item.fiber) || 0), 0)
      : result.fiber;
    if (impossibleMacros({ ...result, fiber })) {
      issues.push({ code: 'IMPOSSIBLE_MACROS', detail: `${result.name}: ${result.calories} kcal with ${result.protein}p/${result.carbs}c/${result.fat}f` });
    }
  }

  if (testCase.empty) {
    const critical = issues.length > 0 || results.some(confidentResult);
    if (results.some(confidentResult) && !issues.length) issues.push({ code: 'NONSENSE_MATCH', detail: `${results[0].name} (${results[0].sourceLabel})` });
    return { outcome: critical ? 'wrong' : 'right', issues, results };
  }
  if (!results.length) return { outcome: 'empty', issues: [emptySearchIssue(response?.pipeline_debug)], results };

  const top = results[0];
  if (!want.test(resultText(top))) {
    if (!honestlyUncertain(top)) issues.push({ code: 'WRONG_TOP_BADGED', detail: `${top.name} (${top.sourceLabel})` });
    const fuzzy = fuzzyIdentityCrossing(testCase.q, resultText(top));
    if (fuzzy) issues.push({ code: 'FUZZY_IDENTITY', detail: `${fuzzy.typed} was matched to ${fuzzy.record}` });
    const buried = results.slice(1, 5).findIndex((result) => want.test(resultText(result)));
    if (buried >= 0) {
      issues.push({ code: 'BURIED', detail: `right food at #${buried + 2}; top was ${top.name} (${top.sourceLabel})` });
      if (confidentResult(top)) issues.push({ code: 'WRONG_CONFIDENT', detail: 'A wrong result ranked ahead of the right one' });
    } else {
      issues.push({ code: confidentResult(top) ? 'WRONG_CONFIDENT' : 'WRONG_ESTIMATE', detail: `top was ${top.name} (${top.sourceLabel})` });
    }
  } else if (testCase.kcal && countableUnit(top.servingUnit)) {
    const kcal = Number(top.calories);
    if (!(kcal >= testCase.kcal[0] && kcal <= testCase.kcal[1])) {
      issues.push({ code: confidentResult(top) ? 'KCAL_CONFIDENT' : 'KCAL', detail: `${top.name}: ${kcal} kcal per ${top.servingQuantity} ${top.servingUnit}, expected ${testCase.kcal[0]}-${testCase.kcal[1]}` });
    }
  }

  const critical = hasSearchReleaseFailure({ issues });
  const wrong = issues.some((issue) => ['WRONG_ESTIMATE', 'KCAL'].includes(issue.code));
  return { outcome: critical ? 'wrong' : wrong ? 'miss' : issues.length ? 'buried' : 'right', issues, results };
}

// Grades a chat reply with the simulated-users grader, then adds impossible-macro checks.
// allowExtra: extra logged items (sides of a meal, split-out components) are fine.
export function gradeChat(testCase, body, gradeMeal) {
  let grade = gradeMeal(testCase, body);
  let issues = grade.issues;
  if (testCase.allowExtra) issues = issues.filter((issue) => !issue.code.startsWith('EXTRA_'));
  issues = [...issues, ...chatImpossibleItems(grade.items)];
  if (grade.outcome === 'clarified_ok' || grade.outcome === 'asked' || grade.outcome === 'error') {
    return { ...grade, issues: [...grade.issues, ...chatImpossibleItems(grade.items)] };
  }
  const critical = issues.some((issue) => ['MISSING', 'PORTION_CONFIDENT', 'EXTRA_CONFIDENT', 'COLLAPSED', 'IMPOSSIBLE_MACROS', 'SHOULD_ASK'].includes(issue.code));
  const allConfident = grade.items.every((item) => ['Verified', 'Matched'].includes(item.confidence_label) && item.review_status !== 'required');
  const outcome = critical ? 'wrong' : issues.length ? 'right_with_review' : allConfident ? 'right_confident' : 'right_labeled_estimate';
  return { ...grade, outcome, issues };
}

export function chatImpossibleItems(items) {
  return items.filter(impossibleMacros).map((item) => ({
    code: 'IMPOSSIBLE_MACROS',
    detail: `${item.food_name}: ${Math.round(item.calories)} kcal with ${item.protein}p/${item.carbs}c/${item.fat}f`,
  }));
}
