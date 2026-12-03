'use client';

import { RouteErrorState } from '@/components/route-error-state';
import { useReportRenderError } from '@/lib/observability/client';
import './globals.css';

export default function GlobalError({ error, reset }: { error: Error; reset: () => void }) {
  useReportRenderError(error);
  return (
    <html lang="en">
      <body>
        <main><RouteErrorState title="MacroMesh couldn’t load" description="Try again in a moment." onRetry={reset} /></main>
      </body>
    </html>
  );
}
