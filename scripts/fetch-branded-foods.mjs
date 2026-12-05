// Builds the branded-foods list for the Food Search sweep from the Open Food Facts full export
// (ODbL, openfoodfacts.org): the most-scanned US products with a brand, a name and nutrition.
// Streams the ~1 GB gzipped TSV once instead of paging the rate-limited search API.
// Usage: BRANDED_COUNT=10000 node scripts/fetch-branded-foods.mjs out.json
import { writeFileSync } from 'node:fs';
import { createInterface } from 'node:readline';
import { Readable } from 'node:stream';
import { createGunzip } from 'node:zlib';

const out = process.argv[2] ?? 'branded-foods.json';
const target = Number(process.env.BRANDED_COUNT ?? 10_000);
const url = process.env.OFF_EXPORT_URL ?? 'https://static.openfoodfacts.org/data/en.openfoodfacts.org.products.csv.gz';

function number(value) {
  if (value === undefined || value === '') return null;
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : null;
}

const response = await fetch(url, { headers: { 'User-Agent': 'MacroMeshFoodSearchBenchmark/1.0' } });
if (!response.ok || !response.body) throw new Error(`Open Food Facts export: HTTP ${response.status}`);
const lines = createInterface({ input: Readable.fromWeb(response.body).pipe(createGunzip()), crlfDelay: Infinity });

let columns = null;
let scanned = 0;
const byKey = new Map();
for await (const line of lines) {
  const cells = line.split('\t');
  if (!columns) {
    columns = Object.fromEntries(cells.map((name, index) => [name, index]));
    for (const name of ['code', 'product_name', 'brands', 'countries_en', 'energy-kcal_100g', 'unique_scans_n']) {
      if (columns[name] === undefined) throw new Error(`missing column ${name}`);
    }
    continue;
  }
  scanned += 1;
  if (scanned % 500_000 === 0) process.stdout.write(`scanned ${scanned} rows, kept ${byKey.size}\n`);
  const cell = (name) => (columns[name] === undefined ? '' : cells[columns[name]] ?? '');
  if (!/United States/.test(cell('countries_en'))) continue;
  const scans = number(cell('unique_scans_n')) ?? 0;
  if (scans < 2) continue;
  const name = cell('product_name').replace(/\s+/g, ' ').trim();
  const brand = (cell('brands').split(',')[0] ?? '').replace(/\s+/g, ' ').trim();
  const kcal100 = number(cell('energy-kcal_100g'));
  if (!name || !brand || name.length > 80 || kcal100 === null || kcal100 < 0 || kcal100 > 950) continue;
  if (!/[a-z]/i.test(name) || /[^\x20-\x7e]/.test(name + brand)) continue;
  const key = `${brand} ${name}`.toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
  const existing = byKey.get(key);
  if (existing && existing.scans >= scans) continue;
  const servingGrams = number(cell('serving_quantity'));
  byKey.set(key, {
    scans,
    food: {
      code: cell('code'),
      brand,
      name,
      servingSize: cell('serving_size').slice(0, 40) || null,
      servingGrams: servingGrams && servingGrams > 0 && servingGrams < 2000 ? servingGrams : null,
      kcal100,
      protein100: number(cell('proteins_100g')) ?? 0,
      carbs100: number(cell('carbohydrates_100g')) ?? 0,
      fat100: number(cell('fat_100g')) ?? 0,
    },
  });
}

const foods = [...byKey.values()].sort((left, right) => right.scans - left.scans).slice(0, target).map((entry) => entry.food);
writeFileSync(out, JSON.stringify(foods));
process.stdout.write(`scanned ${scanned} rows; wrote ${foods.length} most-scanned US branded foods to ${out}\n`);
