import { log } from './log';

export function startTiming(route: string) {
  const started = performance.now();
  let dataMs = 0;
  return {
    async data<T>(read: () => Promise<T>) {
      const dataStarted = performance.now();
      try { return await read(); }
      finally { dataMs += performance.now() - dataStarted; }
    },
    finish() {
      log.info('request.timing', { route, dataMs: Math.round(dataMs), totalMs: Math.round(performance.now() - started) });
    },
  };
}
