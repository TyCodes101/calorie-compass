import type { Prisma } from '@prisma/client';

/**
 * Shared cache for answers from outside lookups (USDA, Open Food Facts, the AI search resolver).
 *
 * Serverless instances each start with an empty memory cache, so without this every new instance
 * asks USDA again for "banana". Rows live in Postgres and expire on their own. The cache is
 * fail-soft: a slow or broken database counts as a miss and never blocks a search.
 */
export type PersistentLookupStore = {
  get<T>(key: string): Promise<T | null>;
  set(key: string, value: unknown, ttlMs: number): Promise<void>;
};

const READ_TIMEOUT_MS = 400;
const WRITE_TIMEOUT_MS = 400;
// One write in this many also clears a batch of expired rows, so the table can't grow forever.
const SWEEP_EVERY_WRITES = 200;
const SWEEP_BATCH = 500;
// Postgres JSON is fine for this, but an outsized answer isn't worth keeping.
const MAX_VALUE_BYTES = 256 * 1024;

function withTimeout<T>(promise: Promise<T>, ms: number): Promise<T | null> {
  return new Promise((resolve) => {
    const timer = setTimeout(() => resolve(null), ms);
    promise.then(
      (value) => { clearTimeout(timer); resolve(value); },
      () => { clearTimeout(timer); resolve(null); },
    );
  });
}

function namespaceOf(key: string) {
  const index = key.lastIndexOf(':');
  return (index > 0 ? key.slice(0, index) : key).slice(0, 120);
}

export function isPersistentLookupCacheEnabled(env: Record<string, string | undefined> = process.env) {
  if (!env.DATABASE_URL) return false;
  if (env.NODE_ENV === 'test' || env.VITEST) return false;
  return !/^(?:0|off|false|no)$/i.test(env.EXTERNAL_LOOKUP_CACHE?.trim() ?? '');
}

let writes = 0;

export function createPrismaLookupStore(): PersistentLookupStore {
  const client = async () => (await import('@/lib/prisma')).prisma;
  return {
    async get<T>(key: string) {
      const row = await withTimeout((async () => (await client()).externalLookupCache.findUnique({
        where: { key },
        select: { value: true, expiresAt: true },
      }))(), READ_TIMEOUT_MS);
      if (!row || row.expiresAt.getTime() <= Date.now()) return null;
      return row.value as T;
    },
    async set(key: string, value: unknown, ttlMs: number) {
      const json = JSON.stringify(value);
      if (json === undefined || json.length > MAX_VALUE_BYTES) return;
      const expiresAt = new Date(Date.now() + ttlMs);
      const data = { value: JSON.parse(json) as Prisma.InputJsonValue, expiresAt };
      await withTimeout((async () => {
        const prisma = await client();
        await prisma.externalLookupCache.upsert({
          where: { key },
          create: { key, namespace: namespaceOf(key), ...data },
          update: data,
        });
        writes += 1;
        if (writes % SWEEP_EVERY_WRITES === 0) {
          const expired = await prisma.externalLookupCache.findMany({
            where: { expiresAt: { lt: new Date() } },
            select: { key: true },
            take: SWEEP_BATCH,
          });
          if (expired.length) {
            await prisma.externalLookupCache.deleteMany({ where: { key: { in: expired.map((row) => row.key) } } });
          }
        }
      })(), WRITE_TIMEOUT_MS);
    },
  };
}

let defaultStore: PersistentLookupStore | null | undefined;

export function getPersistentLookupStore(): PersistentLookupStore | null {
  if (defaultStore === undefined) {
    defaultStore = isPersistentLookupCacheEnabled() ? createPrismaLookupStore() : null;
  }
  return defaultStore;
}

/** Tests only. */
export function setPersistentLookupStoreForTests(store: PersistentLookupStore | null | undefined) {
  defaultStore = store;
}
