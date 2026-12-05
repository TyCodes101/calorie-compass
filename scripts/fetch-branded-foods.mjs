// Downloads the most-scanned US branded foods from Open Food Facts (ODbL, openfoodfacts.org) for the
// branded Food Search sweep. Usage: BRANDED_COUNT=10000 node scripts/fetch-branded-foods.mjs out.json
// Respects the Open Food Facts search limit (10 requests per minute).
import { writeFileSync } from 'node:fs';

const out = process.argv[2] ?? 'branded-foods.json';
const target = Number(process.env.BRANDED_COUNT ?? 10_000);
const pageSize = 100;
const fields = 'code,product_name,brands,serving_size,serving_quantity,nutriments,categories_tags';
const seen = new Set();
const foods = [];

function number(value) {
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : null;
}

function clean(product) {
  const name = String(product.product_name ?? '').replace(/\s+/g, ' ').trim();
  const brand = String(product.brands ?? '').split(',')[0]?.replace(/\s+/g, ' ').trim() ?? '';
  const n = product.nutriments ?? {};
  const kcal100 = number(n['energy-kcal_100g']);
  if (!name || !brand || name.length > 80 || kcal100 === null || kcal100 < 0 || kcal100 > 950) return null;
  if (!/[a-z]/i.test(name) || /[^\x20-\x7e]/.test(name + brand)) return null;
  const key = `${brand} ${name}`.toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
  if (seen.has(key)) return null;
  seen.add(key);
  const servingGrams = number(product.serving_quantity);
  const kcalServing = number(n['energy-kcal_serving']);
  return {
    code: String(product.code ?? ''),
    brand,
    name,
    servingSize: product.serving_size ? String(product.serving_size).slice(0, 40) : null,
    servingGrams: servingGrams && servingGrams > 0 && servingGrams < 2000 ? servingGrams : null,
    kcal100,
    protein100: number(n.proteins_100g) ?? 0,
    carbs100: number(n.carbohydrates_100g) ?? 0,
    fat100: number(n.fat_100g) ?? 0,
    kcalServing: kcalServing !== null && kcalServing >= 0 ? kcalServing : null,
    category: (product.categories_tags ?? []).at(-1)?.replace(/^en:/, '') ?? null,
  };
}

for (let page = 1; foods.length < target && page <= Math.ceil(target / pageSize) * 3; page += 1) {
  const url = `https://world.openfoodfacts.org/api/v2/search?countries_tags_en=united-states&sort_by=unique_scans_n&page_size=${pageSize}&page=${page}&fields=${fields}`;
  let payload = null;
  for (let attempt = 0; attempt < 4 && !payload; attempt += 1) {
    try {
      const response = await fetch(url, { headers: { 'User-Agent': 'MacroMeshFoodSearchBenchmark/1.0' }, signal: AbortSignal.timeout(30_000) });
      if (response.ok) payload = await response.json();
      else await new Promise((resolve) => setTimeout(resolve, 15_000 * (attempt + 1)));
    } catch {
      await new Promise((resolve) => setTimeout(resolve, 15_000 * (attempt + 1)));
    }
  }
  const products = payload?.products ?? [];
  if (!products.length && page > 5) break;
  for (const product of products) {
    const food = clean(product);
    if (food) foods.push(food);
  }
  process.stdout.write(`page ${page}: ${foods.length} foods\n`);
  await new Promise((resolve) => setTimeout(resolve, 6_500));
}

writeFileSync(out, JSON.stringify(foods.slice(0, target)));
process.stdout.write(`wrote ${Math.min(foods.length, target)} foods to ${out}\n`);
