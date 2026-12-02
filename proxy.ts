import type { NextRequest } from 'next/server';
import { NextResponse } from 'next/server';

import { guestSessionCookieName } from '@/lib/auth-session';

export function proxy(request: NextRequest) {
  if (request.cookies.get(guestSessionCookieName)?.value) {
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
