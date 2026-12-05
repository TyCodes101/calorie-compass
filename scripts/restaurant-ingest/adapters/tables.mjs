import { JSDOM } from 'jsdom';

const number = /^(?:\d{1,3}(?:,\d{3})+|\d+)(?:\.\d+)?$/;
const sizes = new Map(Object.entries({
  sm: 'Small', small: 'Small', med: 'Medium', md: 'Medium', medium: 'Medium', lg: 'Large', large: 'Large',
  kids: 'Kids', junior: 'Junior', short: 'Short', tall: 'Tall', grande: 'Grande', venti: 'Venti', trenta: 'Trenta',
  '6"': '6-Inch', '6-inch': '6-Inch', '6 inch': '6-Inch', footlong: 'Footlong',
}));

export function normalizeSize(value) {
  const text = String(value).toLowerCase().trim();
  if (sizes.has(text)) return sizes.get(text);
  const count = text.match(/^(\d+)\s*(?:ct\.?|count|pieces?|pc\.?)$/);
  if (count && Number(count[1]) > 0) return `${count[1]} Count`;
  const volume = text.match(/^(\d+(?:\.\d+)?)\s*(?:fl\.?\s*)?oz\.?$/);
  if (volume && Number(volume[1]) > 0) return `${volume[1]} fl oz`;
  return null;
}

function readRow(name, size, cells, columns, line, result) {
  const canonicalSize = size == null ? null : normalizeSize(size);
  if (!name || (size != null && !canonicalSize)) {
    result.skipped.push({ line, reason: 'missing item name or unrecognized size' });
    return false;
  }
  if (cells.length !== columns.length || !cells.every((value) => number.test(String(value).trim()))) {
    result.skipped.push({ line, reason: 'column count or printed number does not match the layout' });
    return false;
  }
  const values = Object.fromEntries(columns.flatMap((field, index) =>
    field ? [[field, Number(String(cells[index]).replace(/,/g, ''))]] : []));
  result.rows.push({ name: canonicalSize ? `${name} ${canonicalSize}` : name, values, line, size: canonicalSize });
  return true;
}

export function parseSizedPdf(text, source) {
  const result = { rows: [], skipped: [] };
  for (const page of text.split('\f')) {
    let item = null;
    for (const line of page.split(/\r?\n/).map((entry) => entry.trim()).filter(Boolean)) {
      const cells = line.split(/\s{2,}/);
      if (!cells.some((cell) => number.test(cell))) {
        item = null;
        continue;
      }
      const explicitName = cells.length === source.columns.length + 2;
      const name = explicitName ? cells.shift() : item;
      const size = cells.shift();
      if (!explicitName && !normalizeSize(size)) {
        result.skipped.push({ line, reason: 'unexpected size or column count' });
        item = null;
        continue;
      }
      const accepted = readRow(name, size, cells, source.columns, line, result);
      if (explicitName) item = accepted ? name : null;
    }
  }
  return result;
}

export function parseHtmlTable(text, source) {
  const { window } = new JSDOM(text);
  try {
    const result = { rows: [], skipped: [] };
    const table = window.document.querySelector(source.tableSelector);
    if (!table) return result;
    for (const row of table.querySelectorAll('tr')) {
      const cells = [...row.cells];
      if (!cells.some((cell) => cell.localName === 'td')) continue;
      const line = cells.map((cell) => cell.textContent.replace(/\s+/g, ' ').trim()).join(' | ');
      if (cells.some((cell) => cell.colSpan !== 1 || cell.rowSpan !== 1)) {
        result.skipped.push({ line, reason: 'merged cells' });
        continue;
      }
      const parts = line.split(' | ');
      const name = parts.shift();
      const size = source.hasSizeColumn ? parts.shift() ?? '' : null;
      readRow(name, size, parts, source.columns, line, result);
    }
    return result;
  } finally {
    window.close();
  }
}

export function parseJsonRecords(text, source) {
  const result = { rows: [], skipped: [] };
  const path = source.rowsPath ?? [];
  const records = path.reduce((parent, key) => parent?.[key], JSON.parse(text));
  if (!Array.isArray(records)) return result;
  for (const [index, record] of records.entries()) {
    const line = `$${path.map((key) => `[${JSON.stringify(key)}]`).join('')}[${index}]`;
    const name = record?.[source.nameField];
    const size = source.sizeField ? record?.[source.sizeField] ?? '' : null;
    const cells = source.numberFields.map((field) => record?.[field]);
    readRow(typeof name === 'string' ? name.trim() : '', size, cells, source.columns, line, result);
  }
  return result;
}