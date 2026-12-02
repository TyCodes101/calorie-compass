import type { NextRequest } from 'next/server';
import { NextResponse } from 'next/server';

import { guestSessionCookieName } from '@/lib/auth-session';

/**
 * The iOS app identifies itself with its own native session token (Bearer), created by POST /api/session/guest
 * when GET /api/session finds no user. Minting a cookie guest for those requests would answer that check with a
 * throwaway cookie user, so the app would never get a token: its data would ride on a cookie, and guest-to-Apple
 * account migration (which needs the token) would fail.
 */
function isNativeClientRequest(request: NextRequest) {
  return request.headers.get('x-calorie-compass-client')?.toLowerCase() === 'ios'
    || /^Bearer\s+\S/i.test(request.headers.get('authorization') ?? '')
    || Boolean(request.headers.get('x-calorie-compass-native-session')?.trim());
}

export function proxy(request: NextRequest) {
  if (request.cookies.get(guestSessionCookieName)?.value || isNativeClientRequest(request)) {
    return NextResponse.next();
  }

  // First visit: mint the guest session and also put it on the incoming request, so server components rendering
  // this same request resolve the new guest instead of seeing "no session".
  const sessionId = crypto.randomUUID();
  request.cookies.set(guestSessionCookieName, sessionId);
  const response = NextResponse.next({ request: { headers: request.headers } });
  response.cookies.set({
    name: guestSessionCookieName,
    value: sessionId,
    httpOnly: true,
    sameSite: 'lax',
    secure: process.env.NODE_ENV === 'production',
    path: '/',
    maxAge: 60 * 60 * 24 * 365,
  });

  return response;
}

export const config = {
  matcher: ['/((?!_next/static|_next/image|favicon.ico|.*\\.(?:svg|png|jpg|jpeg|gif|webp)$).*)'],
};
