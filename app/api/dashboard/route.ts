import { NextResponse } from 'next/server';

import { getDashboardData } from '@/lib/dashboard';
import { getRequestToday } from '@/lib/request-day';

export async function GET(request: Request) {
  const url = new URL(request.url);
  const date = url.searchParams.get('date') ?? await getRequestToday();
  const dashboard = await getDashboardData(date);

  if (!dashboard) {
    return NextResponse.json({ error: 'No user profile found.' }, { status: 404 });
  }

  return NextResponse.json(dashboard);
}
