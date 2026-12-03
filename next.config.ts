import type { NextConfig } from 'next';
import { withSentryConfig } from '@sentry/nextjs/config';

const nextConfig: NextConfig = {
  typescript: {
    // Next 16.4+ type-checks every file tsconfig includes. Keep the production build gate on app code;
    // test files are checked by Vitest and have their own (looser) fixture typings.
    tsconfigPath: 'tsconfig.build.json',
  },
};

const sentryEnabled = Boolean(process.env.SENTRY_DSN || process.env.NEXT_PUBLIC_SENTRY_DSN);
export default sentryEnabled ? withSentryConfig(nextConfig, {
  authToken: process.env.SENTRY_AUTH_TOKEN,
  sourcemaps: { disable: !process.env.SENTRY_AUTH_TOKEN },
  silent: true,
}) : nextConfig;
