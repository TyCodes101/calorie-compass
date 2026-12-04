import { guardRoute } from '@/lib/rate-limit/route';
import { NextResponse } from 'next/server';
import { boundedJson, BoundedBodyError, bodyErrorResponse } from '@/lib/rate-limit/body';
import { limits } from '@/lib/rate-limit/config';

import { exchangeAppleAuthorizationCode } from '@/lib/auth/apple-account-tokens';
import { isGuestUser } from '@/lib/auth-session';
import { verifyAppleIdentityToken } from '@/lib/auth/apple-token-verification';
import { getNativeAuthScaffoldStatus, validateNativeAppleAuthRequest } from '@/lib/auth/native-auth-contract';
import { getUserForNativeSessionToken, hasNativeSessionPersistence, hashNativeSessionToken, issueNativeSessionForAppleIdentity } from '@/lib/auth/native-session';

/** The shipped iOS bundle ID. Native Sign in with Apple tokens carry it as their audience. */
const DEFAULT_NATIVE_APPLE_AUDIENCE = 'com.tycodes.macromate';

function getExpectedAppleAudience() {
  return (
    process.env.APPLE_AUTH_AUDIENCE?.trim() ||
    process.env.APPLE_CLIENT_ID?.trim() ||
    process.env.NEXT_PUBLIC_APPLE_BUNDLE_ID?.trim() ||
    DEFAULT_NATIVE_APPLE_AUDIENCE
  );
}

export async function POST(request: Request) {
  const limited = await guardRoute(request, 'write');
  if (limited) return limited;

  let body: unknown;

  try {
    body = await boundedJson(request, limits.authBody);
  } catch (error) {
    if (error instanceof BoundedBodyError && error.status === 413) return bodyErrorResponse(error)!;
    return NextResponse.json(
      {
        ok: false,
        error: 'Request body must be valid JSON.',
        code: 'INVALID_NATIVE_AUTH_REQUEST',
      },
      { status: 400 },
    );
  }

  const validation = validateNativeAppleAuthRequest(body);
  if (!validation.ok) {
    return NextResponse.json(
      {
        ok: false,
        error: validation.error,
        code: 'INVALID_NATIVE_AUTH_REQUEST',
      },
      { status: 400 },
    );
  }

  const verification = await verifyAppleIdentityToken({
    identityToken: validation.value.identityToken,
    expectedAudience: getExpectedAppleAudience(),
    nonce: validation.value.nonce,
  });

  if (!verification.ok) {
    const status = verification.code === 'APPLE_TOKEN_CONFIG_MISSING' ? 503 : 401;
    return NextResponse.json(
      {
        ok: false,
        error: verification.error,
        code: verification.code,
      },
      { status },
    );
  }

  const verifiedIdentity = {
    provider: 'apple' as const,
    subject: verification.identity.subject,
    audience: verification.identity.audience,
    issuer: verification.identity.issuer,
    expiresAt: verification.identity.expiresAt,
    issuedAt: verification.identity.issuedAt,
    email: verification.identity.email,
    emailVerified: verification.identity.emailVerified,
  };

  if (!hasNativeSessionPersistence()) {
    return NextResponse.json(
      {
        ok: false,
        code: 'NATIVE_SESSION_PERSISTENCE_UNAVAILABLE',
        error: 'Durable database persistence is required before a native account session can be issued.',
        identity: verifiedIdentity,
      },
      { status: 503 },
    );
  }

  try {
    const code = validation.value.authorizationCode;
    const appleRefreshToken = code
      ? await exchangeAppleAuthorizationCode(code, verification.identity.subject, verification.identity.audience)
      : null;
    const guestToken = request.headers.get('authorization')?.match(/^Bearer\s+(\S+)$/i)?.[1];
    const previousUser = await getUserForNativeSessionToken(guestToken);
    const nativeGuest = guestToken && previousUser && isGuestUser(previousUser)
      ? { userId: previousUser.id, tokenHash: hashNativeSessionToken(guestToken) }
      : undefined;
    const issued = await issueNativeSessionForAppleIdentity({
      identity: verification.identity,
      nativeGuest,
      ...(appleRefreshToken ? { appleRefreshToken } : {}),
    });
    return NextResponse.json({
      ok: true,
      code: 'NATIVE_APPLE_SESSION_ISSUED',
      sessionIssued: true,
      identity: verifiedIdentity,
      account: {
        mode: 'account',
        userId: issued.user.id,
        provider: issued.provider,
        canUpgradeGuest: false,
      },
      session: {
        token: issued.token,
        expiresAt: issued.expiresAt.toISOString(),
        tokenType: 'Bearer',
      },
      remainingBeforeFullNativeAuth: getNativeAuthScaffoldStatus().accountLifecycle.requiredBeforeEnablement,
    });
  } catch {
    return NextResponse.json(
      {
        ok: false,
        code: 'NATIVE_SESSION_PERSISTENCE_FAILED',
        error: 'Apple identity was verified, but the native session could not be persisted.',
      },
      { status: 500 },
    );
  }
}
