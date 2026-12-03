import { captureMessage } from '@sentry/nextjs';

type Fields = Record<string, string | number | boolean | null>;

function write(level: 'info' | 'warn' | 'error', event: string, fields: Fields = {}) {
  console[level](JSON.stringify({ ...fields, event, level }));
  if (level === 'error' && process.env.SENTRY_DSN) {
    captureMessage(event, {
      level: 'error',
      tags: { route: String(fields.route ?? 'unknown') },
      ...(event === 'ios.diagnostic' ? { contexts: { diagnostic: fields } } : {}),
    });
  }
}

export const log = {
  info: (event: string, fields?: Fields) => write('info', event, fields),
  warn: (event: string, fields?: Fields) => write('warn', event, fields),
  error: (event: string, fields?: Fields) => write('error', event, fields),
};

export function apiFailure(route: string, requestId = crypto.randomUUID() as string) {
  log.error('api.unexpected_error', { route, requestId });
  return Response.json({ error: 'Something went wrong. Try again in a moment.', requestId }, {
    status: 500, headers: { 'x-macromesh-request-id': requestId },
  });
}
