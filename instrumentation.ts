import type { Instrumentation } from 'next';

export async function register() {
  if (process.env.SENTRY_DSN) await import('./sentry.server.config');
  if (process.env.NEXT_RUNTIME === 'nodejs') {
    const [{ installOpenAIUsageTracking }, { sharedCounterStore }] = await Promise.all([
      import('./lib/observability/openai-usage'),
      import('./lib/rate-limit/store'),
    ]);
    // Spend counters need a database or Redis; without either, usage is still logged.
    installOpenAIUsageTracking(() => (process.env.DATABASE_URL || process.env.UPSTASH_REDIS_REST_URL ? sharedCounterStore() : null));
  }
}

export const onRequestError: Instrumentation.onRequestError = async (error, request, context) => {
  if (!process.env.SENTRY_DSN) return;
  const { captureRequestError } = await import('@sentry/nextjs');
  captureRequestError(error, request, context);
};
