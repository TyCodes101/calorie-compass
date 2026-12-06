import { prisma } from '@/lib/prisma';
import { parseHotfixRows, type FoodHotfixRule } from '@/lib/nutrition/trust/hotfixes';

/**
 * Reads active FoodHotfix rows, cached per server instance for a minute so a new fix is live everywhere
 * within about a minute and a request never waits on more than one small query. If the database is
 * unavailable the last good list is kept (or none), so a fix table outage never breaks logging.
 */
const ttlMs = 60_000;
const timeoutMs = 800;
let cached: { rules: FoodHotfixRule[]; at: number } | null = null;
let inflight: Promise<FoodHotfixRule[]> | null = null;

async function fetchRules(): Promise<FoodHotfixRule[]> {
  const now = new Date();
  const rows = await prisma.foodHotfix.findMany({
    where: { active: true, OR: [{ expiresAt: null }, { expiresAt: { gt: now } }] },
    select: { id: true, action: true, recordMatch: true, queryMatch: true, replacement: true, note: true },
    take: 500,
  });
  return parseHotfixRows(rows);
}

export async function loadFoodHotfixes(now = Date.now()): Promise<FoodHotfixRule[]> {
  if (!process.env.DATABASE_URL) return [];
  if (cached && now - cached.at < ttlMs) return cached.rules;
  inflight ??= Promise.race([
    fetchRules(),
    new Promise<never>((_, reject) => setTimeout(() => reject(new Error('timeout')), timeoutMs)),
  ]).then((rules) => {
    cached = { rules, at: Date.now() };
    return rules;
  }).catch(() => {
    console.warn('food_hotfixes.unavailable');
    // Retry in 10 s rather than on every request while the database is down.
    cached = { rules: cached?.rules ?? [], at: Date.now() - ttlMs + 10_000 };
    return cached.rules;
  }).finally(() => {
    inflight = null;
  });
  return inflight;
}

/** Tests only. */
export function resetFoodHotfixCache() {
  cached = null;
  inflight = null;
}
