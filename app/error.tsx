'use client';

import { RouteErrorState } from '@/components/route-error-state';
import { useReportRenderError } from '@/lib/observability/client';

export default function RouteError({ error, reset }: { error: Error & { digest?: string }; reset: () => void }) {
  useReportRenderError(error);
  return (
    <RouteErrorState
      title="We hit a loading issue"
      description="The app could not finish this screen cleanly. A quick retry usually gets you back where you were."
      onRetry={reset}
    />
  );
}
