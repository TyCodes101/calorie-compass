import { init } from '@sentry/nextjs';
import { privateSentryOptions } from '@/lib/observability/sentry-privacy';

const dsn = process.env.NEXT_PUBLIC_SENTRY_DSN;
if (dsn) {
  init({ dsn, ...privateSentryOptions });
}
