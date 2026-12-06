import { describe, expect, it } from 'vitest';
import { deterministicParse, splitMealText } from '@/lib/nutrition/ir/deterministicParse';
import { groundIrField, field } from '@/lib/nutrition/ir/mealIr';

const one = (text: string) => {
  const items = deterministicParse(text);
  expect(items.length, `${text} -> ${JSON.stringify(items.map((i) => i.text))}`).toBe(1);
  return items[0];
};

describe('deterministicParse locks sizes, counts, fractions and units', () => {
  it.each([
    ['large fries', 'large'],
    ['small fries', 'small'],
    ['a medium coke', 'medium'],
    ['kids meal nuggets', 'kids'],
    ['fun size snickers', 'mini'],
    ['venti latte', 'venti'],
  ])('%s -> size %s', (text, size) => {
    expect(one(text).size?.value).toBe(size);
    expect(one(text).size?.source).toBe('deterministic');
  });

  it('does not read "medium rare" as a size', () => {
    expect(one('medium rare steak').size).toBeNull();
  });

  it('3 rolls keeps the count', () => {
    const item = one('3 rolls');
    expect(item.count?.value).toBe(3);
  });

  it('half a chipotle burrito -> fraction 0.5; brand left to grounded AI fill', () => {
    const item = one('half a chipotle burrito');
    expect(item.fraction?.value).toBe(0.5);
    // "chipotle" alone is also a pepper, so the parser doesn't lock the brand...
    expect(item.brand).toBeNull();
    // ...but the AI may set it, because the word is in the user's text.
    expect(groundIrField('brand', item.brand, 'Chipotle', item.text, '').field?.value).toBe('Chipotle');
  });

  it('large pizza by myself -> whole item, size large', () => {
    const item = one('large pizza by myself');
    expect(item.size?.value).toBe('large');
    expect(item.wholeItem?.value).toBe(true);
  });

  it('12 oz prime rib -> 12 oz weight, not fl oz', () => {
    const item = one('12 oz prime rib');
    expect(item.amount?.value).toEqual({ qty: 12, unit: 'oz' });
  });

  it('20 oz gatorade -> fl oz', () => {
    const item = one('20 oz gatorade');
    expect(item.amount?.value).toEqual({ qty: 20, unit: 'fl oz' });
  });

  it('42 gram fairlife is a protein line, not a serving weight', () => {
    const item = one('42 gram fairlife');
    expect(item.nutrientLine?.value).toEqual({ nutrient: 'protein', grams: 42 });
    expect(item.amount).toBeNull();
  });

  it('150 g of chicken breast stays a weight', () => {
    const item = one('150 g of chicken breast');
    expect(item.amount?.value).toEqual({ qty: 150, unit: 'g' });
    expect(item.nutrientLine).toBeNull();
  });

  it('1/2 cup rice -> 0.5 cup', () => {
    const item = one('1/2 cup rice');
    expect(item.amount?.value).toEqual({ qty: 0.5, unit: 'cup' });
  });

  it('quarter of a watermelon -> fraction 0.25', () => {
    expect(one('a quarter of a watermelon').fraction?.value).toBe(0.25);
  });

  it('"ate half" attaches to the previous item', () => {
    const items = deterministicParse('a large pizza, ate half');
    expect(items).toHaveLength(1);
    expect(items[0].fraction?.value).toBe(0.5);
    expect(items[0].size?.value).toBe('large');
  });

  it('two pizza emoji -> count 2', () => {
    expect(one('🍕🍕').count?.value).toBe(2);
  });

  it('"a few bites of" is not a count of 3 items', () => {
    const item = one('a few bites of cake');
    expect(item.count?.value ?? null).not.toBe(3);
  });

  it('skim milk -> nonfat, 2 percent milk -> reduced', () => {
    expect(one('a glass of skim milk').fatLevel?.value).toBe('nonfat');
    expect(one('2% milk').fatLevel?.value).toBe('reduced');
  });
});

describe('splitMealText', () => {
  it('splits commas and quantity-led "and"', () => {
    expect(splitMealText('2 eggs and 1 slice of toast, coffee')).toHaveLength(3);
  });
  it('keeps "mac and cheese" and "peanut butter and jelly" whole', () => {
    expect(splitMealText('mac and cheese')).toHaveLength(1);
    expect(splitMealText('peanut butter and jelly sandwich')).toHaveLength(1);
  });
});

describe('groundIrField', () => {
  it('drops an LLM brand the user never said', () => {
    const r = groundIrField('brand', null, 'Core Power', 'elote', '');
    expect(r.field).toBeNull();
    expect(r.drop?.reason).toBe('ungrounded');
  });
  it('drops an invented "Elite" variant', () => {
    const r = groundIrField('variant', null, 'Elite', 'core power chocolate shake', '');
    expect(r.field).toBeNull();
  });
  it('keeps a grounded variant', () => {
    const r = groundIrField('variant', null, 'Elite', 'core power elite chocolate', '');
    expect(r.field?.value).toBe('Elite');
    expect(r.field?.source).toBe('llm');
  });
  it('a locked deterministic size beats the LLM', () => {
    const r = groundIrField('size', field('large', 'deterministic'), 'small', 'large fries', '');
    expect(r.field?.value).toBe('large');
    expect(r.drop?.reason).toBe('locked');
  });
  it('grounded only in the previous turn -> source context', () => {
    const r = groundIrField('brand', null, 'Chipotle', 'a burrito bowl', 'I went to chipotle');
    expect(r.field?.source).toBe('context');
  });
});
