import { guardRoute } from '@/lib/rate-limit/route';
import { NextResponse } from 'next/server';

import { deleteNativeAccount } from '@/lib/account-lifecycle';
import { isGuestUser } from '@/lib/auth-session';
import { getNativeAccountSessionFromRequest } from '@/lib/auth/native-session';
import { apiFailure } from '@/lib/observability/log';

function nativeSessionErrorResponse(result: Extract<Awaited<ReturnType<typeof getNativeAccountSessionFromRequest>>, { ok: false }>) {
  return NextResponse.json(
    {
      ok: false,
      code: result.code,
      error: result.error,
    },
    { status: result.status },
  );
}

export async function DELETE(request: Request) {
  const limited = await guardRoute(request, 'write');
  if (limited) return limited;

  const nativeSession = await getNativeAccountSessionFromRequest(request);
  if (!nativeSession.ok) {
    return nativeSessionErrorResponse(nativeSession);
  }

  if (!nativeSession.user || isGuestUser(nativeSession.user)) {
    return NextResponse.json({
      ok: false, code: 'ACCOUNT_SESSION_REQUIRED', error: 'Use Delete my data in Profile.',
    }, { status: 403 });
  }

  try {
    const result = await deleteNativeAccount({
      accountUserId: nativeSession.session.userId,
    });

    return NextResponse.json({
      ok: true,
      code: 'NATIVE_ACCOUNT_DELETED',
      ...result,
    });
  } catch {
    return apiFailure('/api/account/native/delete');
  }
}
