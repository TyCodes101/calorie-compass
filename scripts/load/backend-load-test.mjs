// Load test for the non-AI backend routes people hit most: History, Today, saving a meal, editing it, deleting it.
//
// Run it against a LOCAL build pointed at a throwaway database seeded with scripts/db/perf-seed.sql, never against
// production or a preview (previews share the production database). AI routes are left out on purpose: they spend
// real OpenAI money, and their latency is measured from preview logs instead (see docs/backend/LOAD_TEST.md).
//
//   LOAD_BASE_URL=http://127.0.0.1:3456 LOAD_USERS=200 LOAD_SECONDS=30 node scripts/load/backend-load-test.mjs
//
// Each virtual user signs in as one of the seeded users (guest cookie u1..uN, see LOAD_TEST.md) from its own
// forwarded IP, so per-user and per-IP rate limits behave as they would with real people.
import { createHash } from 'node:crypto';

const base = (process.env.LOAD_BASE_URL ?? 'http://127.0.0.1:3456').replace(/\/$/, '');
const host = new URL(base).hostname;
if (!['127.0.0.1', 'localhost', '::1'].includes(host) && process.env.LOAD_ALLOW_REMOTE !== 'yes') {
  console.error(`Refusing to load test ${host}. Point LOAD_BASE_URL at a local build.`);
  process.exit(2);
}
const users = Number(process.env.LOAD_USERS ?? 50);
const seconds = Number(process.env.LOAD_SECONDS ?? 20);
const thinkMs = Number(process.env.LOAD_THINK_MS ?? 0);

function guestCookie(userId) {
  const h = createHash('md5').update(userId).digest('hex');
  return `cc_guest_session=${h.slice(0, 8)}-${h.slice(8, 12)}-4${h.slice(13, 16)}-a${h.slice(17, 20)}-${h.slice(20, 32)}`;
}

const meal = (n) => ({
  meal_type: 'lunch',
  confidence_score: 0.9,
  raw_text: `load test meal ${n}`,
  items: [
    { food_name: 'Chicken breast', quantity: 6, unit: 'oz', calories: 280, protein: 52, carbs: 0, fat: 6, fiber: 0, sugar: 0, sodium: 120 },
    { food_name: 'White rice', quantity: 1, unit: 'cup', calories: 205, protein: 4, carbs: 45, fat: 0, fiber: 1, sugar: 0, sodium: 2 },
  ],
});

const stats = new Map();
function record(name, ms, status) {
  const s = stats.get(name) ?? { ms: [], status: {} };
  s.ms.push(ms);
  s.status[status] = (s.status[status] ?? 0) + 1;
  stats.set(name, s);
}

async function call(name, user, ip, path, init = {}) {
  const started = performance.now();
  let status = 0;
  let body = null;
  try {
    const response = await fetch(base + path, {
      ...init,
      headers: { 'content-type': 'application/json', cookie: guestCookie(user), 'x-forwarded-for': ip, ...(init.headers ?? {}) },
      signal: AbortSignal.timeout(30_000),
    });
    status = response.status;
    body = await response.json().catch(() => null);
  } catch {
    status = 'network';
  }
  record(name, performance.now() - started, status);
  return { status, body };
}

const deadline = Date.now() + seconds * 1000;
let saved = 0;
async function virtualUser(index) {
  const user = `u${index + 1}`;
  const ip = `10.${(index >> 16) & 255}.${(index >> 8) & 255}.${(index & 255) + 1}`;
  while (Date.now() < deadline) {
    const roll = Math.random();
    if (roll < 0.35) {
      const page = await call('GET /api/meals (History)', user, ip, '/api/meals?limit=50');
      if (page.body?.nextCursor && Math.random() < 0.3) {
        await call('GET /api/meals (older page)', user, ip, `/api/meals?limit=50&before=${encodeURIComponent(page.body.nextCursor)}`);
      }
    } else if (roll < 0.7) {
      await call('GET /api/dashboard (Today)', user, ip, '/api/dashboard');
    } else {
      const created = await call('POST /api/meals (save)', user, ip, '/api/meals', { method: 'POST', body: JSON.stringify(meal(saved += 1)) });
      const id = created.body?.meal?.id;
      if (id && Math.random() < 0.5) {
        await call('PATCH /api/meals/:id (edit)', user, ip, `/api/meals/${id}`, { method: 'PATCH', body: JSON.stringify({ ...meal(0), notes: 'edited' }) });
      }
      if (id) await call('DELETE /api/meals/:id (cleanup)', user, ip, `/api/meals/${id}`, { method: 'DELETE' });
    }
    if (thinkMs) await new Promise((resolve) => setTimeout(resolve, Math.random() * thinkMs * 2));
  }
}

const startedAt = performance.now();
await Promise.all(Array.from({ length: users }, (_, i) => virtualUser(i)));
const elapsed = (performance.now() - startedAt) / 1000;

const pct = (sorted, p) => sorted[Math.min(sorted.length - 1, Math.floor(sorted.length * p))];
let total = 0;
const rows = [];
for (const [name, s] of stats) {
  const sorted = s.ms.sort((a, b) => a - b);
  total += sorted.length;
  rows.push({
    route: name,
    requests: sorted.length,
    p50: Math.round(pct(sorted, 0.5)),
    p95: Math.round(pct(sorted, 0.95)),
    p99: Math.round(pct(sorted, 0.99)),
    status: Object.entries(s.status).map(([k, v]) => `${k}:${v}`).join(' '),
  });
}
console.log(JSON.stringify({ users, seconds: Number(elapsed.toFixed(1)), requests: total, rps: Number((total / elapsed).toFixed(1)) }));
console.table(rows);
