import { NextRequest } from 'next/server';
import { describe, expect, it } from 'vitest';

import { guestSessionCookieName } from '@/lib/auth-session';
import { proxy } from '@/proxy';

describe('guest session proxy', () => {
  it('mints a guest session on first visit and forwards it to the same request', () => {
    const request = new NextRequest('https://example.test/history');
    const response = proxy(request);

    const minted = response.cookies.get(guestSessionCookieName)?.value;
    expect(minted).toMatch(/^[0-9a-f-]{36}$/);
    // The rewritten request headers carry the cookie so server components see the session immediately.
    expect(response.headers.get('x-middleware-request-cookie')).toContain(`${guestSessionCookieName}=${minted}`);
  });

  it('leaves an existing guest session alone', () => {
    const request = new NextRequest('https://example.test/history', {
      headers: { cookie: `${guestSessionCookieName}=existing-session` },
    });
    const response = proxy(request);

    expect(response.cookies.get(guestSessionCookieName)).toBeUndefined();
    expect(response.headers.get('x-middleware-request-cookie')).toBeNull();
  });

  it.each([
    ['the iOS client header', { 'x-calorie-compass-client': 'ios' }],
    ['a native Bearer token', { authorization: 'Bearer native-token' }],
    ['the native session header', { 'x-calorie-compass-native-session': 'native-token' }],
  ])('does not mint a cookie guest for requests with %s', (_label, headers) => {
    const request = new NextRequest('https://example.test/api/session', { headers });
    const response = proxy(request);

    expect(response.cookies.get(guestSessionCookieName)).toBeUndefined();
    expect(response.headers.get('x-middleware-request-cookie')).toBeNull();
  });
});
