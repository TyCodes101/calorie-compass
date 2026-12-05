// Live branded-food check against a deployment: Food Search (database only, AI off, so it costs no
// OpenAI budget) for a paced sample of Open Food Facts products, and AI chat logging for a smaller
// sample. Paced so production's USDA (1,000/hour) and FatSecret quotas keep room for real users.
// Usage: SIM_BASE_URL=... BRANDED_FOODS_FILE=foods.json BRANDED_SHARD=1 BRANDED_SHARDS=2 \
//        BRANDED_LIVE_COUNT=2000 BRANDED_CHAT_COUNT=100 node scripts/sweep-branded-live.mjs
import { readFileSync } from 'node:fs';

const baseUrl = (process.env.SIM_BASE_URL ?? '').trim().replace(/\/$/, '');
const file = process.env.BRANDED_FOODS_FILE;
if (!baseUrl || !file) {
  process.stdout.write('SIM_BASE_URL or BRANDED_FOODS_FILE missing; skipped.\n');
  process.exit(0);
}
const foods = JSON.parse(readFileSync(file, 'utf8'));
const liveCount = Number(process.env.BRANDED_LIVE_COUNT ?? 2000);
const chatCount = Number(process.env.BRANDED_CHAT_COUNT ?? 100);
const shard = Number(process.env.BRANDED_SHARD ?? 1);
const shards = Number(process.env.BRANDED_SHARDS ?? 1);
const intervalMs = Number(process.env.BRANDED_INTERVAL_MS ?? 18_000);
const bypass = process.env.VERCEL_AUTOMATION_BYPASS_SECRET?.trim();

const words = (text) => String(text ?? '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim().split(' ').filter((word) => word.length > 1);
const stem = (word) => (word.length > 3 ? word.replace(/(?:es|s)$/, '') : word);
const filler = new Set(['and', 'with', 'the', 'of', 'in', 'for', 'oz', 'fl', 'ct', 'pack', 'original', 'flavor', 'flavored', 'inc', 'co', 'llc', 'company', 'brand', 'brands', 'foods']);

// Spread the sample across the popularity list, then take this shard's slice.
const step = Math.max(1, Math.floor(foods.length / liveCount));
const sample = foods.filter((_, index) => index % step === 0).slice(0, liveCount);
const mine = sample.filter((_, index) => index % shards === shard - 1);
const chatSample = shard === 1 ? sample.filter((_, index) => index % Math.max(1, Math.floor(sample.length / chatCount)) === 0).slice(0, chatCount) : [];

let cookie = '';
let onCookie = 0;
async function call(path, init = {}) {
  if (onCookie >= 100) { cookie = ''; onCookie = 0; }
  onCookie += 1;
  for (let attempt = 0; attempt < 3; attempt += 1) {
    try {
      const response = await fetch(`${baseUrl}${path}`, {
        ...init,
        headers: {
          Accept: 'application/json',
          'X-Calorie-Compass-Client': 'user-simulation',
          ...(init.body ? { 'Content-Type': 'application/json' } : {}),
          ...(init.headers ?? {}),
          ...(bypass ? { 'x-vercel-protection-bypass': bypass } : {}),
          ...(cookie ? { Cookie: cookie } : {}),
        },
        signal: AbortSignal.timeout(45_000),
      });
      const setCookie = response.headers.get('set-cookie');
      if (setCookie && !cookie) cookie = setCookie.split(';')[0];
      if (response.status === 429) {
        await new Promise((resolve) => setTimeout(resolve, Math.max(1, Number(response.headers.get('retry-after')) || 15) * 1000));
        attempt -= 1;
        continue;
      }
      if (response.status >= 500) throw new Error(`status ${response.status}`);
      return await response.json();
    } catch {
      await new Promise((resolve) => setTimeout(resolve, 3000 * (attempt + 1)));
    }
  }
  return null;
}

function covers(food, text) {
  const have = new Set(words(text).map(stem));
  const brand = words(food.brand).filter((word) => !filler.has(word)).map(stem);
  const name = words(food.name).filter((word) => !filler.has(word) && !/^\d/.test(word)).map(stem);
  const brandOk = !brand.length || brand.some((word) => have.has(word));
  const nameHits = name.filter((word) => have.has(word)).length;
  return brandOk && (!name.length || nameHits / name.length >= 0.5);
}

function impossible(row) {
  const kcal = Number(row.calories) || 0;
  const protein = Number(row.protein) || 0;
  const macro = 4 * protein + 4 * (Number(row.carbs) || 0) + 9 * (Number(row.fat) || 0);
  return macro >= 40 && (kcal + 10 < macro * 0.8 || 4 * protein > kcal + 5);
}

const tally = {};
const bump = (key) => { tally[key] = (tally[key] ?? 0) + 1; };

for (const food of mine) {
  const started = Date.now();
  const query = `${food.brand} ${food.name}`;
  const body = await call(`/api/food-search?q=${encodeURIComponent(query)}`, { headers: { 'x-macromesh-ai-consent': 'denied' } });
  const results = body?.results ?? [];
  const top = results[0];
  let outcome;
  if (!body) outcome = 'error';
  else if (!top) outcome = 'empty';
  else if (covers(food, `${top.name} ${top.brand ?? ''} ${top.restaurant ?? ''}`)) outcome = 'right';
  else if (results.slice(1, 5).some((result) => covers(food, `${result.name} ${result.brand ?? ''}`))) outcome = 'buried';
  else outcome = top.needsReview || top.estimated ? 'wrong_flagged' : 'wrong_confident';
  bump(`search:${outcome}`);
  const confidentImpossible = results.filter((result) => !result.needsReview && impossible(result)).length;
  if (confidentImpossible) bump('search:confident_impossible_macros');
  process.stdout.write(`BRANDEDLIVE ${JSON.stringify({ q: query, outcome, top: top ? `${top.name} | ${top.sourceLabel} | ${top.calories} kcal/${top.servingQuantity} ${top.servingUnit}` : null, confidentImpossible })}\n`);
  await new Promise((resolve) => setTimeout(resolve, Math.max(0, intervalMs - (Date.now() - started))));
}

for (const food of chatSample) {
  const started = Date.now();
  const text = `1 serving of ${food.brand} ${food.name}`;
  const body = await call('/api/meal-assistant', { method: 'POST', body: JSON.stringify({ message: text, state: { mealType: 'snack' }, conversationHistory: [{ role: 'user', text }] }) });
  const items = body?.meal?.items ?? [];
  const expected = food.servingGrams ? food.kcal100 * food.servingGrams / 100 : null;
  const total = items.reduce((sum, item) => sum + (Number(item.calories) || 0), 0);
  const named = items.some((item) => covers(food, item.food_name));
  let outcome;
  if (!body) outcome = 'error';
  else if (!items.length) outcome = body?.next_state?.pendingClarification ? 'asked' : 'empty';
  else if (items.some(impossible)) outcome = 'impossible_macros';
  else if (!named) outcome = 'wrong_food';
  else if (expected && expected > 20 && (total < expected * 0.65 || total > expected * 1.5)) outcome = 'portion_off';
  else outcome = 'right';
  bump(`chat:${outcome}`);
  process.stdout.write(`BRANDEDCHAT ${JSON.stringify({ text, outcome, expected: expected ? Math.round(expected) : null, items: items.map((item) => `${item.food_name} ${Math.round(item.calories)} kcal ${item.confidence_label}`) })}\n`);
  await new Promise((resolve) => setTimeout(resolve, Math.max(0, 6000 - (Date.now() - started))));
}

process.stdout.write(`BRANDEDLIVESUMMARY ${JSON.stringify({ shard, searched: mine.length, chatted: chatSample.length, ...tally })}\n`);
