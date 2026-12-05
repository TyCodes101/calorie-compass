// @vitest-environment node
import { describe, expect, it, vi } from 'vitest';
import { compileCandidates, fetchSource, sourceConfiguration } from '../../scripts/restaurant-ingest/batch.mjs';
import { normalizeSize, parseHtmlTable, parseJsonRecords, parseSizedPdf } from '../../scripts/restaurant-ingest/adapters/tables.mjs';

const source = {
  id: 'fixture_official', chain: 'Fixture Grill', aliases: ['fixture grill', 'fg grill'],
  domain: 'example.test', url: 'https://example.test/nutrition.pdf', format: 'pdf',
  termsReviewed: true, automatedAccessAllowed: true,
  columns: ['servingGrams', 'calories', 'fat', 'carbs', 'protein', 'fiber', 'sugar', 'sodium'],
};
const meta = { retrievedAt: '2026-12-05', sha256: 'b'.repeat(64) };
const numbers = '100 190 10 18 7 0 0 300';

describe('official chain batch parser', () => {
  it('produces a scoped candidate and an exact per-row receipt from the fixed layout', () => {
    const line = `French Fries   ${numbers}`;
    const result = compileCandidates(line, source, meta);
    expect(result.candidates).toMatchObject([{
      canonicalName: 'Fixture Grill French Fries', servingGrams: 100, calories: 190, protein: 7, carbs: 18, fat: 10,
      aliases: ['fixture grill french fries', 'fg grill french fries'], heldBack: 'generic_name',
    }]);
    expect(Object.values(result.provenance)).toEqual([{
      rowId: result.candidates[0].id, sourceUrl: source.url, retrievedAt: meta.retrievedAt,
      documentSha256: meta.sha256, printedLine: line, parser: 'pdftotext-layout', columns: source.columns,
    }]);
  });

  it('drops rows with different column counts, implausible macros, combos and ambiguous printed numbers', () => {
    const result = compileCandidates([
      `Short table    ${numbers} 200`,
      'Implausible    100 800 1 1 1 0 0 300',
      `Chicken Combo    ${numbers}`,
      'Threshold Burger   100 190 10 18 7 <1 0 300',
    ].join('\n'), source, meta);
    expect(result.candidates).toEqual([]);
    expect(result.skippedCount).toBe(1);
    expect(result.rejected.map(({ reason }) => reason)).toEqual([
      expect.stringContaining('from macros'), 'combo or meal', 'qualified numeric value',
    ]);
  });

  it('retains the base name over valid size sub-rows and resets it at the next page', () => {
    const text = [
      'Item  Size  Grams  Calories  Fat  Carbs  Protein  Fiber  Sugar  Sodium',
      'Milkshake  Sm  100  190  10  18  7  0  0  300',
      'Med  150  250  12  25  9  2  19  320',
      'Milkshake  Jumbo Tall  190  300  12  30  14  2  24  350',
      '\fLg  250  400  17  45  16  2  32  375',
    ].join('\n');
    const { rows, skipped } = parseSizedPdf(text, source);
    expect(rows.map(({ name }) => name)).toEqual(['Milkshake Small', 'Milkshake Medium']);
    expect(skipped).toHaveLength(2);
    expect(normalizeSize('8 ct')).toBe('8 Count');
    expect(normalizeSize('16 oz')).toBe('16 fl oz');
    expect(normalizeSize('6"')).toBe('6-Inch');
  });

  it('requires exact table columns, reads sizes and rejects merged HTML cells', () => {
    const cells = numbers.split(' ').map((n) => `<td>${n}</td>`).join('');
    const html = `<table id="nutrition"><tr><th>Dish</th></tr><tr><td>Fries</td><td>Med</td>${cells}</tr>
      <tr><td>Fries</td><td colspan="2">Large</td>${cells}</tr></table>`;
    const layout = { ...source, format: 'html', tableSelector: '#nutrition', hasSizeColumn: true };
    expect(sourceConfiguration(layout)).toBe(true);
    const { rows, skipped } = parseHtmlTable(html, layout);
    expect(rows).toMatchObject([{ name: 'Fries Medium' }]);
    expect(skipped).toMatchObject([{ reason: 'merged cells' }]);
  });

  it('records JSON paths and skips null numeric fields', () => {
    const layout = { ...source, format: 'json', rowsPath: ['menu'], nameField: 'dish', numberFields: source.columns };
    const good = { dish: 'Fries', ...Object.fromEntries(source.columns.map((field, index) => [field, Number(numbers.split(' ')[index])])) };
    const text = JSON.stringify({ menu: [good, { ...good, calories: null }] });
    const { rows, skipped } = parseJsonRecords(text, layout);
    expect(rows).toMatchObject([{ line: '$["menu"][0]', values: { calories: 190 } }]);
    expect(skipped).toMatchObject([{ line: '$["menu"][1]' }]);
  });
});

describe('official chain source access', () => {
  it('never requests an off-domain URL or an unreviewed source', async () => {
    const fetch = vi.fn();
    await expect(fetchSource({ ...source, url: 'https://elsewhere.test/a.pdf' }, fetch)).resolves.toMatchObject({ status: 'NO_ACCESS' });
    await expect(fetchSource({ ...source, termsReviewed: false }, fetch)).resolves.toMatchObject({ status: 'NO_ACCESS' });
    expect(fetch).not.toHaveBeenCalled();
  });

  it('checks robots before requesting a document and stops on a disallow', async () => {
    const fetch = vi.fn().mockResolvedValueOnce(new Response('User-agent: *\nDisallow: /nutrition.pdf'));
    await expect(fetchSource(source, fetch)).resolves.toMatchObject({ status: 'NO_ACCESS' });
    expect(fetch.mock.calls).toEqual([['https://example.test/robots.txt']]);
  });

  it.each([403, 429, 302])('stops on document HTTP %s', async (status) => {
    const fetch = vi.fn()
      .mockResolvedValueOnce(new Response('User-agent: *\nAllow: /'))
      .mockResolvedValueOnce(new Response(null, { status }));
    await expect(fetchSource(source, fetch)).resolves.toEqual({ status: 'BLOCKED', reason: `document HTTP ${status}` });
    expect(fetch.mock.calls).toEqual([['https://example.test/robots.txt'], [source.url]]);
  });
});