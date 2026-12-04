'use client';

import { useEffect } from 'react';

export function useReportRenderError(error: Error) {
  useEffect(() => {
    if (!process.env.NEXT_PUBLIC_SENTRY_DSN) return;
    void import('@sentry/nextjs').then(({ captureException }) => captureException(error));
  }, [error]);
}
