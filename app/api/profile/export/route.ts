import { NextResponse } from 'next/server';
import { guardRoute } from '@/lib/rate-limit/route';

import { accountExportResponse } from '@/lib/account-export-response';
import { exportNativeAccountData } from '@/lib/account-lifecycle';
import { getCurrentUserWithProfile } from '@/lib/current-user';
import { logWriteFailure } from '@/lib/persistence';

/**
 * Web export. Uses the same full export as the app (profile, meals, favorites and custom foods, daily totals,
 * weights, sign-in providers), so both platforms hand people the same file.
 */
export async function GET(request: Request) {
  const limited = await guardRoute(request, 'write');
  if (limited) return limited;

  try {
    const user = await getCurrentUserWithProfile();
    if (!user) {
      return NextResponse.json({ error: 'Sign in or start as a guest to export your data.' }, { status: 401 });
    }
    const payload = await exportNativeAccountData({ accountUserId: user.id });
    if (!payload) {
      return NextResponse.json({ error: 'We couldn’t find any data for this account.' }, { status: 404 });
    }
    return accountExportResponse(payload);
  } catch (error) {
    logWriteFailure('profile.export.route', error);
    return NextResponse.json({ error: 'We couldn’t export your data right now. Please try again.' }, { status: 500 });
  }
}
