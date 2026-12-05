import { describe, expect, it } from 'vitest';
import { deterministicParse } from '@/lib/nutrition/ir/deterministicParse';
import { field } from '@/lib/nutrition/ir/mealIr';
import { checkFields } from '@/lib/nutrition/trust/fieldContract';

const ir = (text: string) => deterministicParse(text)[0]!;

describe('field contract', () => {
  it('mini snickers matches a Minis record, not a full bar', () => {
    expect(checkFields(ir('a mini snickers'), { name: 'Snickers Minis', brand: 'Mars' }).verdicts.size).toBe('match');
    const full = checkFields(ir('a mini snickers'), { name: 'Snickers Bar', brand: 'Mars' });
    expect(full.verdicts.size).toBe('conflict');
    expect(full.overall).toBe('conflict');
  });

  it('a Cub Meal record adds a kids size nobody said', () => {
    const r = checkFields(ir('chicken tenders from culvers'), { name: "Chicken Tenders Cub Meal", restaurant: "Culver's" });
    expect(r.verdicts.size).toBe('unstated_added');
    expect(r.overall).not.toBe('exact');
  });

  it('greek yogurt is not whole-milk greek yogurt', () => {
    const r = checkFields(ir('greek yogurt'), { name: 'Yogurt, Greek, whole milk, plain' });
    expect(r.verdicts.fatLevel).toBe('unstated_added');
    expect(r.overall).toBe('compatible');
    expect(r.reason).toMatch(/fat level/);
  });

  it('stated nonfat vs a whole-milk record is a conflict', () => {
    expect(checkFields(ir('nonfat greek yogurt'), { name: 'Yogurt, Greek, whole milk, plain' }).overall).toBe('conflict');
  });

  it('rice is never dirty rice', () => {
    expect(checkFields(ir('a cup of rice'), { name: 'Rice, dirty' }).verdicts.preparation).toBe('unstated_added');
  });

  it('plain chicken breast with a fried record is unstated_added; grilled vs broiled is compatible', () => {
    expect(checkFields(ir('chicken breast'), { name: 'Chicken breast, fried, coated' }).verdicts.preparation).toBe('unstated_added');
    expect(checkFields(ir('grilled chicken breast'), { name: 'Chicken breast, broiled' }).verdicts.preparation).toBe('compatible');
    expect(checkFields(ir('grilled chicken breast'), { name: 'Chicken breast, fried' }).verdicts.preparation).toBe('conflict');
  });

  it('core power vs a Core Power Elite record: Elite was not said', () => {
    const r = checkFields(ir('core power chocolate shake'), { name: 'Core Power Elite Chocolate', brand: 'Fairlife' });
    expect(r.verdicts.variant).toBe('unstated_added');
  });

  it('a context-sourced variant ("the elite one") must be on the record', () => {
    const item = { ...ir('core power chocolate shake'), variant: field('Elite', 'context' as const) };
    expect(checkFields(item, { name: 'Core Power Elite Chocolate', brand: 'Fairlife' }).verdicts.variant).toBe('match');
    expect(checkFields(item, { name: 'Core Power Chocolate', brand: 'Fairlife' }).verdicts.variant).toBe('conflict');
  });

  it('42 gram fairlife needs the 42 g protein record', () => {
    expect(checkFields(ir('the 42 gram fairlife shake'), { name: 'Fairlife Core Power 42g Protein Chocolate', brand: 'Fairlife' }).verdicts.nutrientLine).toBe('match');
    expect(checkFields(ir('the 42 gram fairlife shake'), { name: 'Fairlife Core Power 26g Protein Chocolate', brand: 'Fairlife' }).verdicts.nutrientLine).toBe('conflict');
  });

  it('a store-brand company product for a generic food is an added brand', () => {
    const r = checkFields(ir('margherita pizza'), { name: 'MARGHERITA PIZZA', brand: 'Fairway Operating Corp.' });
    expect(r.verdicts.brand).toBe('unstated_added');
    expect(r.overall).not.toBe('exact');
  });

  it('a named brand vs another brand is a conflict', () => {
    expect(checkFields(ir('a quest bar'), { name: 'ONE Protein Bar', brand: 'ONE Brands' }).overall).toBe('conflict');
  });

  it('a plain generic record for a plain food is exact', () => {
    expect(checkFields(ir('a banana'), { name: 'Banana, raw' }).overall).toBe('exact');
  });
});
