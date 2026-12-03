import type { Instrumentation } from 'next';

export async function register() {
  if (process.env.SENTRY_DSN) await import('./sentry.server.config');
}

export const onRequestError: Instrumentation.onRequestError = async (error, request, context) => {
  if (!process.env.SENTRY_DSN) return;
  const { captureRequestError } = await import('@sentry/nextjs');
  captureRequestError(error, request, context);
};
