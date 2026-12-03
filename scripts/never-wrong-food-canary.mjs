const baseUrl = process.env.PREVIEW_BASE_URL?.replace(/\/$/, '');
if (!baseUrl) throw new Error('Set PREVIEW_BASE_URL to an approved preview URL.');

const seeds = [
  ['2 eggs', ['egg'], ['egg salad', 'egg sandwich']], ['3 egg whites', ['egg white'], ['whole egg']],
  ['an apple', ['apple'], ['apple pie', 'apple juice']], ['banana', ['banana'], ['banana bread']],
  ['peanut butter 2 tbsp', ['peanut butter'], ['peanut butter cup']], ['orange', ['orange'], ['orange chicken', 'orange juice']],
  ['corn', ['corn'], ['corn dog', 'cornbread', 'corn chips']], ['milk 1 cup', ['milk'], ['milkshake', 'chocolate']],
  ['cream cheese 2 tbsp', ['cream cheese'], ['cheesecake']], ['tuna 1 can', ['tuna'], ['tuna salad sandwich']],
  ['turkey 3 oz', ['turkey'], ['turkey sandwich']], ['rice 1 cup', ['rice'], ['rice pudding', 'fried rice']],
  ['cheese 1 slice', ['cheese'], ['cheesecake', 'cheese pizza']], ['strawberries 1 cup', ['strawber'], ['shortcake', 'yogurt']],
  ['pumpkin', ['pumpkin'], ['pumpkin pie']], ['carrots', ['carrot'], ['carrot cake']],
  ['lemon', ['lemon'], ['lemonade', 'lemon bar']], ['coconut', ['coconut'], ['coconut oil']],
  ['chocolate 1 oz', ['chocolate'], ['chocolate milk', 'chocolate cake']], ['oats', ['oat'], ['oat milk']],
  ['almonds 1 oz', ['almond'], ['almond milk', 'almond butter']], ['beef 4 oz', ['beef'], ['beef jerky', 'beef stew']],
  ['Diet Coke 12 oz', ['diet coke'], ['coca-cola classic']], ['Coke Zero', ['coke zero'], ['diet coke']],
  ['Coke', ['coke'], ['diet coke', 'coke zero']], ['Sprite Zero', ['sprite zero'], ['sprite']],
  ['decaf latte grande with skim', ['latte'], ['whole milk']], ['unsweetened almond milk 1 cup', ['almond milk'], ['original']],
  ['fat-free Greek yogurt', ['greek yogurt'], ['whole milk']], ['Greek yogurt plain', ['greek yogurt'], ['honey']],
  ['2% milk 1 cup', ['milk'], ['whole milk']], ['skim milk', ['skim milk'], ['whole milk']],
  ['light mayo 1 tbsp', ['mayo'], ['regular mayonnaise']], ['sugar-free Red Bull', ['red bull'], ['regular']],
  ['brown rice 1 cup', ['brown rice'], ['white rice']], ['whole wheat bread 2 slices', ['whole wheat'], ['white bread']],
  ['low sodium soy sauce', ['soy sauce'], ['regular']], ['oat milk latte', ['latte'], ['whole milk']],
  ['1 cup rice', ['rice'], ['dry rice']], ['1 cup dry rice', ['dry rice'], ['cooked rice']],
  ['1 bowl of oatmeal', ['oatmeal'], ['dry rolled oats']], ['2 cups pasta', ['pasta'], ['dry pasta']],
  ['6 oz chicken breast', ['chicken'], ['nuggets', 'chicken soup']], ['8 oz raw chicken breast', ['raw chicken'], ['cooked chicken']],
  ['4 oz grilled salmon', ['salmon'], ['smoked salmon']], ['fried egg', ['egg'], ['boiled']],
  ['2 boiled eggs', ['egg'], ['fried']], ['baked potato', ['potato'], ['french fries']],
  ['chicken thigh skinless', ['chicken'], ['skin-on']], ['3 slices bacon', ['bacon'], ['raw bacon']],
];

let criticalErrors = 0;
for (const [query, expectedTerms, forbiddenTerms] of seeds) {
  const url = new URL('/api/food-search', baseUrl);
  url.searchParams.set('q', query);
  const response = await fetch(url);
  if (!response.ok) throw new Error(`${query}: HTTP ${response.status}`);
  const body = await response.json();
  const results = Array.isArray(body.results) ? body.results : [];
  for (const result of results) {
    const items = Array.isArray(result.items) ? result.items : [];
    for (const item of items) {
      const identity = String(item.food_name ?? '').toLowerCase();
      const confident = ['Matched', 'Verified'].includes(item.confidence_label);
      const wrongIdentity = forbiddenTerms.some((term) => identity.includes(term));
      const expectedIdentityFound = expectedTerms.some((term) => identity.includes(term));
      if (confident && (wrongIdentity || !expectedIdentityFound)) {
        criticalErrors += 1;
        console.error(`${query}: confident identity mismatch (${item.confidence_label})`);
      }
    }
  }
}

console.log(`Checked ${seeds.length} food queries against ${baseUrl}. Critical silent errors: ${criticalErrors}.`);
if (criticalErrors) process.exitCode = 1;
