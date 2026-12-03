import type { ErrorEvent } from '@sentry/nextjs';

export const privateSentryOptions = {
  dataCollection: {
    userInfo: false, cookies: false, httpHeaders: false, httpBodies: [], urlQueryParams: false,
    genAI: { inputs: false, outputs: false }, databaseQueryData: false, stackFrameVariables: false, frameContextLines: 0,
  },
  tracesSampleRate: 0,
  maxBreadcrumbs: 0,
  enableLogs: false,
  beforeSend: scrubErrorEvent,
};

export function scrubErrorEvent(event: ErrorEvent): ErrorEvent {
  const diagnostics = event.message === 'ios.diagnostic' ? event.contexts?.diagnostic : undefined;
  return {
    event_id: event.event_id,
    timestamp: event.timestamp,
    platform: event.platform,
    level: event.level,
    release: event.release,
    environment: event.environment,
    type: event.type,
    message: event.message === 'api.unexpected_error' || event.message === 'ios.diagnostic'
      ? event.message : undefined,
    exception: event.exception ? {
      values: event.exception.values?.map((value) => ({
        type: value.type && /^[\w.]{1,70}$/.test(value.type) ? value.type : 'Error',
        value: 'MacroMesh reported an error.',
        stacktrace: value.stacktrace ? {
          frames: value.stacktrace.frames?.map((frame) => ({
            filename: frame.filename?.split(/[?#]/)[0]?.split(/[\\/]/).at(-1)?.replace(/[^\w.-]/g, ''),
            lineno: frame.lineno,
            colno: frame.colno,
            in_app: frame.in_app,
          })),
        } : undefined,
      })),
    } : undefined,
    tags: event.tags?.route && /^\/api\/[a-z/[\]-]{1,80}$/.test(String(event.tags.route))
      ? { route: event.tags.route } : undefined,
    contexts: diagnostics ? { diagnostic: diagnostics } : undefined,
  };
}
