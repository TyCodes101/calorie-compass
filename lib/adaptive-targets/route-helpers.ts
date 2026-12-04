import { NextResponse } from 'next/server';

import type { AdaptiveUser } from './service';

/** Narrows the current user to what the adaptive service needs, or null when there is no profile yet. */
export function toAdaptiveUser(user: { id: string; profile?: unknown } | null): AdaptiveUser | null {
  if (!user?.profile) return null;
  return user as AdaptiveUser;
}

export function noProfileResponse() {
  return NextResponse.json({ error: 'Set up your goals first.' }, { status: 404 });
}
