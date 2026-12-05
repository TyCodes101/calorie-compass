/**
 * Vague amounts people use ("a few chips", "a sliver of pie", "a lot of popcorn") read to the parser
 * as missing information, so it asks a question or picks a tiny database serving (8 g of popcorn for
 * "a lot"). Each phrase here is rewritten to the plain amount it usually means, so the meal logs as a
 * sensible estimate instead. Amounts are typical single portions (USDA FNDDS portion weights and
 * common package sizes), not exact.
 */
// `unless`: when the message says this, `fallback` is used instead (the amount without assumed nutrition).
type PortionRewrite = { pattern: RegExp; replace: string; source: string; unless?: RegExp; fallback?: string };

export const portionRewrites: PortionRewrite[] = [
  // "a lot of popcorn": a big bowl, about 8 cups popped (USDA: 1 cup air-popped is 8 g).
  { pattern: /\b(?:a lot of|lots of|tons of|a ton of|a whole lot of|a big bowl of)\s+popcorn\b/gi, replace: '8 cups of popcorn (about 88 g, 440 kcal)', source: 'USDA FNDDS popcorn cup = 8-11 g; oil-popped 500 kcal/100 g (the amount is a guess, so it logs as an estimate)',
    // "a big bowl of air-popped popcorn": keep only the amount so the stated preparation decides the calories.
    unless: /\b(?:air[\s-]?popped|no (?:butter|oil)|without (?:butter|oil)|plain|skinny|light|kettle|caramel|movie|theater|theatre|buttered|microwave)\b/i, fallback: '8 cups of popcorn' },
  { pattern: /\b(?:a lot of|lots of|tons of|a ton of)\s+(chips|fries|french fries)\b/gi, replace: '2 servings of $1', source: '2x the 1 oz / medium serving' },
  // "a few chips": about 10 chips, a third of a 1 oz serving.
  { pattern: /\b(?:a few|a couple|a handful of)\s+(chips|tortilla chips|potato chips|crackers|pretzels)\b/gi, replace: '1 handful of $1 (about 10)', source: '1 oz is ~15-28 chips' },
  { pattern: /\b(?:a few|a couple of|a couple)\s+(fries|french fries)\b/gi, replace: '10 $1', source: 'one fry is ~3-4 g' },
  // "a sliver of pie": about half a normal slice.
  { pattern: /\ba (?:sliver|thin slice|tiny slice|small sliver) of\s+(pie|cake|cheesecake|pizza)\b/gi, replace: 'half a slice of $1', source: 'sliver = ~1/2 slice' },
  { pattern: /\b(?:a bite|a couple bites|a few bites|two bites) of\s+(pie|cake|cheesecake|pizza|brownie|cookie)\b/gi, replace: 'a quarter slice of $1', source: 'bite = ~1/4 slice' },
  // "a large pizza by myself" / "a whole large pizza": 8 slices.
  { pattern: /\b(?:a|one|1|the|an entire|a whole)\s+(?:whole\s+)?large\s+pizza\s+(?:by myself|to myself|all by myself|alone|on my own)\b/gi, replace: 'a whole large pizza (8 slices)', source: 'large pizza = 8 slices' },
  { pattern: /\b(?:a|an entire|the whole|a whole)\s+(?:whole\s+)?large\s+pizza\b(?!\s*(?:\(|slices?\b|pieces?\b))/gi, replace: 'a whole large pizza (8 slices)', source: 'large pizza = 8 slices' },
  // "a mini snickers": fun size.
  // "a mini snickers": one unwrapped mini, about 8-9 g and 40-45 kcal (fun size is the bigger 17 g bar).
  { pattern: /\b(?:a|one|1)\s+(?:mini|bite[\s-]?size)\s+(snickers|twix|milky way|kit ?kat|reeses|reese's|butterfinger|3 musketeers|baby ruth|almond joy|mounds|hershey'?s?)\b(?!\s*(?:bar|cup)s?\s*\()/gi, replace: '1 $1 Minis piece (about 9 g, 42 kcal)', source: 'Snickers Minis: 4 pieces = 36 g, 170 kcal' },
  // "a heaping plate", "a huge plate", "a big plate": about one and a half plates.
  { pattern: /(?:\b(?:a|one)\s+|^)(?:heaping|huge|giant|massive|big|large|pretty big)\s+plate of\s+/gi, replace: '1.5 plates of ', source: 'sized up ~1.5x' },
];

export function expandPortionWords(message: string) {
  let expanded = message;
  for (const rewrite of portionRewrites) {
    const replace = rewrite.unless && rewrite.fallback && rewrite.unless.test(message) ? rewrite.fallback : rewrite.replace;
    expanded = expanded.replace(rewrite.pattern, replace);
  }
  return expanded;
}
