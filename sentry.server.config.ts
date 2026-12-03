import { init } from '@sentry/nextjs';
import { privateSentryOptions } from '@/lib/observability/sentry-privacy';

const dsn = process.env.SENTRY_DSN;
if (dsn) {
  init({ dsn, ...privateSentryOptions });
}
