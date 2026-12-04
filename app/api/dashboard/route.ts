import { guardRoute } from '@/lib/rate-limit/route';
import { NextResponse } from 'next/server';

import { getDashboardData } from '@/lib/dashboard';
import { getRequestToday } from '@/lib/request-day';
import { apiFailure } from '@/lib/observability/log';
import { startTiming } from '@/lib/observability/timing';

export async function GET(request: Request) {
  const limited = await guardRoute(request, 'lookup');
  if (limited) return limited;

  const timing = startTiming('/api/dashboard');
  try {
    const url = new URL(request.url);
    const date = url.searchParams.get('date') ?? await getRequestToday();
    const dashboard = await timing.data(() => getDashboardData(date));
    if (!dashboard) return NextResponse.json({ error: 'No user profile found.' }, { status: 404 });
    return NextResponse.json(dashboard);
  } catch {
    return apiFailure('/api/dashboard');
  } finally {
    timing.finish();
  }
}
