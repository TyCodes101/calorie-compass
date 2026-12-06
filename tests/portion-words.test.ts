import { describe, expect, it } from 'vitest';

import { expandFoodShorthand } from '@/lib/ai/messageAmounts';
import { expandPortionWords } from '@/lib/nutrition/trust/portionWords';

describe('vague amounts become plain amounts (estimate, do not ask)', () => {
  it.each([
    ['a lot of popcorn', '8 cups of popcorn (about 88 g, 440 kcal)'],
    ['a big bowl of popcorn, air-popped without butter', '8 cups of popcorn, air-popped without butter'],
    ['a few chips', '1 handful of chips (about 10)'],
    ['a sliver of pie', 'half a slice of pie'],
    ['a large pizza by myself', 'a whole large pizza (8 slices)'],
    ['ate a whole large pizza', 'ate a whole large pizza (8 slices)'],
    ['a mini snickers', '1 snickers Minis piece'],
    ['a mini twix', '1 twix Minis piece'],
    ['a heaping plate of fried rice', '1.5 plates of fried rice'],
    ['big plate of spaghetti and meatballs', '1.5 plates of spaghetti and meatballs'],
  ])('%s', (message, expected) => {
    expect(expandPortionWords(message)).toBe(expected);
  });

  it('leaves exact amounts and unrelated words alone', () => {
    expect(expandPortionWords('2 cups of popcorn')).toBe('2 cups of popcorn');
    expect(expandPortionWords('a large pizza slice')).toBe('a large pizza slice');
    expect(expandPortionWords('a slice of pie')).toBe('a slice of pie');
    expect(expandPortionWords('a few almonds')).toBe('a few almonds');
  });

  it('runs before the parser sees the message', () => {
    expect(expandFoodShorthand('a few chips')).toBe('1 handful of chips (about 10)');
  });
});
