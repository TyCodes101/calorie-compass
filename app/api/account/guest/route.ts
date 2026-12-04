import { guardRoute } from '@/lib/rate-limit/route';
import { NextResponse } from 'next/server';

import { deleteNativeAccount } from '@/lib/account-lifecycle';
import { isGuestUser } from '@/lib/auth-session';
import { getNativeAccountSessionFromRequest } from '@/lib/auth/native-session';

export async function DELETE(request: Request) {
  const limited = await guardRoute(request, 'write');
  if (limited) return limited;

  try {
    const session = await getNativeAccountSessionFromRequest(request);
    if (!session.ok) {
      return NextResponse.json({ ok: false, code: session.code, error: session.error }, { status: session.status });
    }
    if (!isGuestUser(session.user)) {
      return NextResponse.json({
        ok: false, code: 'GUEST_SESSION_REQUIRED', error: 'Use Delete account in Profile.',
      }, { status: 403 });
    }

    const result = await deleteNativeAccount({ accountUserId: session.session.userId, guestOnly: true });
    if (!result) {
      return NextResponse.json({
        ok: false, code: 'GUEST_SESSION_REQUIRED', error: 'Refresh your session and try again.',
      }, { status: 403 });
    }

    return NextResponse.json({ ok: true, code: 'GUEST_DATA_DELETED', ...result });
  } catch {
    return NextResponse.json({
      ok: false, code: 'GUEST_DELETE_FAILED', error: 'We couldn’t delete your data. Try again.',
    }, { status: 500 });
  }
}
