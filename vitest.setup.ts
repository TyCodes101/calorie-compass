import '@testing-library/jest-dom/vitest';
import { cleanup } from '@testing-library/react';
import { afterEach } from 'vitest';

import { resetProviderCaches } from '@/lib/nutrition/providers/providerCache';

// Fixture tests import getMockParsedMeal directly; runtime tests keep the production-safe default.
process.env.ALLOW_MOCK_MEAL_PARSER = 'false';
// Automated tests must never consume live nutrition-provider quota, even when
// a developer has credentials in an ignored local environment file.
process.env.CALORIE_API_KEY = '';
process.env.FATSECRET_CLIENT_ID = '';
process.env.FATSECRET_CLIENT_SECRET = '';
process.env.OPEN_FOOD_FACTS_ENABLED = 'false';
process.env.UPC_DATABASE_ENABLED = 'false';
process.env.UPC_DATABASE_API_KEY = '';

// Node 25+ ships its own localStorage/sessionStorage globals, which are unusable without
// --localstorage-file and shadow jsdom's. CI images that move to a new Node (Codemagic)
// then fail every test that touches storage. Install an in-memory Storage when needed.
class MemoryStorage implements Storage {
  private store = new Map<string, string>();
  get length() { return this.store.size; }
  clear() { this.store.clear(); }
  getItem(key: string) { return this.store.has(key) ? this.store.get(key)! : null; }
  key(index: number) { return Array.from(this.store.keys())[index] ?? null; }
  removeItem(key: string) { this.store.delete(key); }
  setItem(key: string, value: string) { this.store.set(key, String(value)); }
}

function isUsableStorage(storage: unknown): storage is Storage {
  try {
    return typeof (storage as Storage | undefined)?.clear === 'function'
      && typeof (storage as Storage).getItem === 'function';
  } catch {
    return false;
  }
}

for (const name of ['localStorage', 'sessionStorage'] as const) {
  const current = typeof window === 'undefined' ? undefined : (() => { try { return window[name]; } catch { return undefined; } })();
  if (typeof window !== 'undefined' && !isUsableStorage(current)) {
    const storage = new MemoryStorage();
    Object.defineProperty(window, name, { configurable: true, value: storage });
    Object.defineProperty(globalThis, name, { configurable: true, value: storage });
  }
}

afterEach(() => {
  cleanup();
});

// Provider answers are cached across calls (USDA, Open Food Facts, AI resolver). Each test mocks
// its own provider responses, so start every test with an empty cache.
afterEach(() => {
  resetProviderCaches();
});
