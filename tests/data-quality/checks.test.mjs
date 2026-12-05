import { describe, expect, it } from 'vitest';
import { auditCatalog, baselineFrom, blockingFindings } from '../../lib/nutrition/dataQuality/checks.mjs';

const now = Date.parse('2026-12-05T12:00:00Z');
const source = { id: 'example', brand: 'Example Grill', sourceType: 'OFFICIAL_RESTAURANT' };
const standard = {
  id: 'burger', sourceId: source.id, brand: source.brand, canonicalName: 'Example Grill Burger',
  calories: 310, protein: 15, carbs: 40, fat: 10, fiber: 0, servingGrams: 140,
  retrievedAt: '2026-12-01', sourceUrl: 'https://example.test/nutrition.pdf',
  aliases: ['example grill burger'],
};
const sourceRules = { example: { domains: ['example.test'], aliases: ['eg grill'] } };

function report(rows, options = {}) {
  const provenance = Object.fromEntries(rows.map((row) => [row.id, {
    rowId: row.id, sourceUrl: row.sourceUrl, retrievedAt: row.retrievedAt,
    documentSha256: 'a'.repeat(64), printedLine: row.canonicalName,
    parser: 'synthetic', columns: ['calories', 'protein', 'carbs', 'fat'],
  }]));
  return auditCatalog({ sources: [source], foods: rows }, { now, sourceRules, provenance, ...options });
}

function codes(rows, options) {
  return [...new Set(report(rows, options).map(({ code }) => code))];
}

describe('catalog quality', () => {
  it('accepts a scoped restaurant burger with a complete receipt', () => {
    expect(report([standard])).toEqual([]);
  });

  it.each([
    ['NO_RECEIPT', { sourceUrl: 'https://third-party.test/menu' }],
    ['NO_RECEIPT', { sourceUrl: 'https://user@example.test/menu' }],
    ['NO_RECEIPT', { retrievedAt: '2026-11-31' }],
    ['UNVERIFIED_BADGE', { retrievedAt: undefined }],
    ['LABEL_MATH', { calories: 11400 }],
    ['ENERGY_DENSITY', { calories: 11400, canonicalName: 'Example Grill Protein Bar' }],
    ['ENERGY_DENSITY', { servingGrams: 60 }],
    ['ENERGY_DENSITY', { calories: 310, servingGrams: 200, canonicalName: 'Example Grill Latte' }],
    ['ALIAS_GENERIC', { aliases: ['burger'] }],
    ['GTIN_CHECK', { barcode: '036000291453' }],
    ['GTIN_CHECK', { barcode: '00036000291452x' }],
  ])('reports %s when the row violates its rule', (code, row) => {
    expect(codes([{ ...standard, ...row }])).toContain(code);
  });

  it('requires receipt metadata for every Verified badge', () => {
    expect(codes([standard], { provenance: {} })).toEqual(['NO_RECEIPT', 'UNVERIFIED_BADGE']);
  });

  it('accounts for fiber and printed polyols in a protein bar', () => {
    const bar = {
      ...standard, canonicalName: 'Example Grill Cookies & Cream Protein Bar',
      calories: 190, protein: 21, carbs: 22, fat: 8, fiber: 13, polyols: 4, servingGrams: 60,
    };
    expect(codes([bar])).toEqual([]);
    const pastry = { ...bar, canonicalName: 'Example Grill Protein Pastry', calories: 180, protein: 20, carbs: 24, fiber: 9, polyols: undefined };
    expect(report([pastry])).toMatchObject([{ code: 'LABEL_MATH_POLYOL_SUSPECT', severity: 'warn', detail: expect.stringContaining('230 kcal') }]);
    expect(codes([{ ...pastry, polyols: 0 }])).toEqual(['LABEL_MATH']);
  });

  it('accepts a shake between the beverage and shake limits', () => {
    expect(codes([{ ...standard, servingGrams: 200, canonicalName: 'Example Grill Shake' }])).toEqual([]);
  });

  it('uses GS1 checks and compares equivalent zero-padded GTINs', () => {
    expect(codes([{ ...standard, barcode: '036000291452' }])).toEqual([]);
    expect(codes([
      { ...standard, barcode: '036000291452' },
      { ...standard, id: 'side', canonicalName: 'Example Grill Side', barcode: '00036000291452', aliases: ['example grill side'] },
    ])).toEqual(['DUPLICATE']);
  });

  it.each([
    ['Fries Medium', 'Fries Large', 330, 310, 360],
    ['Sub 6 inch', 'Sub Footlong', 100, 120, 200],
    ['Nuggets 8 Count', 'Nuggets 12 Count', 200, 210, 300],
    ['Latte Tall', 'Latte Grande', 160, 120, 200],
  ])('checks size order and permits same-item aliases (%s, %s)', (small, large, smallCalories, wrongCalories, correctCalories) => {
    const row = (id, name, calories) => ({ ...standard, id, canonicalName: `Example Grill ${name}`, calories, protein: 0, fat: 0, carbs: calories / 4, servingGrams: 400, aliases: ['example grill sides'] });
    expect(codes([row('small', small, smallCalories), row('large', large, wrongCalories)])).toContain('SIZE_ORDER');
    expect(codes([row('small', small, smallCalories), row('large', large, correctCalories)])).toEqual([]);
  });

  it('detects duplicate names and distinguishing nutrition differences', () => {
    const same = { ...standard, id: 'another', canonicalName: 'Example Grill Burger!' };
    expect(codes([standard, same])).toEqual(['DUPLICATE']);
    expect(codes([standard, { ...same, sugar: 1 }])).toEqual(['DUPLICATE_CONFLICT']);
    expect(codes([standard, { ...same, active: false }])).toEqual([]);
  });

  it('accepts signature aliases but flags any other food claiming one', () => {
    const signature = { ...standard, aliases: ['smash stack'] };
    const options = { signatures: [{ chain: source.brand, phrase: 'Smash Stack' }] };
    expect(codes([signature], options)).toEqual([]);
    expect(codes([signature, { ...signature, id: 'chicken', canonicalName: 'Example Grill Chicken' }], options)).toEqual(['ALIAS_SHARED']);
  });

  it('warns after 180 days, fails after 365 and compares latest source values', () => {
    expect(report([{ ...standard, retrievedAt: '2026-06-01' }])).toMatchObject([{ code: 'STALE', severity: 'warn' }]);
    expect(report([{ ...standard, retrievedAt: '2025-12-01' }])).toMatchObject([{ code: 'STALE', severity: 'fail' }]);
    expect(codes([standard], { sourceDrift: { burger: { calories: 311 } } })).toEqual(['SOURCE_DRIFT']);
    expect(codes([standard], { sourceDrift: { burger: { calories: 310 } } })).toEqual([]);
  });

  it('allows only existing ratcheted rows and fails when one changes', () => {
    const findings = report([{ ...standard, aliases: ['fries'] }], { provenance: {} });
    const baseline = baselineFrom(findings);
    expect(blockingFindings(findings, baseline)).toEqual([]);
    expect(blockingFindings(findings, baseline, new Set(['burger']))).toEqual(findings);
    expect(blockingFindings(findings, {})).toEqual(findings);
    expect(blockingFindings(report([standard]), baseline)).toEqual([]);
  });
});