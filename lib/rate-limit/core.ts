export const minute = 60_000;
export const hour = 60 * minute;
export const day = 24 * hour;

export type Window = { key: string; start: number; duration: number; limit: number; cost: number };
export interface CounterStore {
  consume(window: Window): Promise<boolean> | boolean;
}

export function fixedWindow(key: string, duration: number, limit: number, now: number, cost = 1): Window {
  return { key: key + ':' + duration, start: Math.floor(now / duration) * duration, duration, limit, cost };
}

export function memoryStore(maxKeys = 10_000): CounterStore {
  const counters = new Map<string, { start: number; count: number }>();
  return {
    consume(window) {
      const previous = counters.get(window.key);
      if (previous && previous.start > window.start) return false;
      const count = previous?.start === window.start ? previous.count : 0;
      if (count + window.cost > window.limit) return false;
      counters.delete(window.key);
      counters.set(window.key, { start: window.start, count: count + window.cost });
      if (counters.size > maxKeys) {
        const oldest = counters.keys().next().value;
        if (oldest !== undefined) counters.delete(oldest);
      }
      return true;
    },
  };
}

export async function checkLimit(store: CounterStore, window: Window, now: number, failClosed: boolean) {
  try {
    return {
      allowed: await store.consume(window),
      retryAfterSeconds: Math.max(1, Math.ceil((window.start + window.duration - now) / 1000)),
      unavailable: false,
    };
  } catch {
    return { allowed: !failClosed, retryAfterSeconds: 60, unavailable: true };
  }
}
