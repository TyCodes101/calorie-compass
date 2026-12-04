import { cookies, headers } from 'next/headers';
import type { UserProfile } from '@prisma/client';

import { buildGuestUserEmail, getGuestPlaceholderName, guestSessionCookieName } from '@/lib/auth-session';
import { getUserForNativeSessionToken } from '@/lib/auth/native-session';
import { prisma } from '@/lib/prisma';
import { defaultProfileSettings } from '@/lib/profile-settings';
import { limitRequest } from '@/lib/rate-limit/policy';

export function hasDatabaseConnectionString() {
  return Boolean(process.env.DATABASE_URL);
}

function buildLocalMockUserWithProfile() {
  const now = new Date();
  return {
    id: 'local-demo-user',
    name: 'Tyler',
    email: 'local-demo@guest.caloriecompass.local',
    demo: true,
    createdAt: now,
    updatedAt: now,
    profile: {
      id: 'local-demo-profile',
      userId: 'local-demo-user',
      age: null,
      heightCm: null,
      weightLbs: null,
      goal: 'MAINTAIN' as const,
      activityLevel: 'MODERATE' as const,
      dailyCalorieGoal: 2200,
      proteinGoal: 160,
      aiPreferenceNotes: null,
      goalWeightLbs: null,
      weeklyRateLbs: null,
      adaptiveTargetsEnabled: false,
      createdAt: now,
      updatedAt: now,
    },
  };
}

async function readGuestSessionId() {
  try {
    const cookieStore = await cookies();
    return cookieStore.get(guestSessionCookieName)?.value ?? null;
  } catch {
    return null;
  }
}

async function readNativeSessionToken() {
  try {
    const headerStore = await headers();
    const authorization = headerStore.get('authorization');
    const bearerMatch = authorization?.match(/^Bearer\s+(.+)$/i);
    return bearerMatch?.[1]?.trim() || headerStore.get('x-calorie-compass-native-session')?.trim() || null;
  } catch {
    return null;
  }
}

/** True when Prisma rejected a write because a unique constraint already holds the row. */
function isUniqueConstraintError(error: unknown) {
  return typeof error === 'object' && error !== null && (error as { code?: unknown }).code === 'P2002';
}

/**
 * Pages and routes load several things in parallel, and each may be first to create the guest user or profile.
 * Prisma's upsert is not always a single atomic statement, so the losers of that race can hit the unique
 * constraint. Retrying once finds the winner's row and takes the update path.
 */
async function upsertWithConflictRetry<T>(upsert: () => Promise<T>): Promise<T> {
  try {
    return await upsert();
  } catch (error) {
    if (!isUniqueConstraintError(error)) throw error;
    return upsert();
  }
}

async function getOrCreateGuestUserWithProfile() {
  const sessionId = await readGuestSessionId();
  if (!sessionId) {
    return null;
  }

  const email = buildGuestUserEmail(sessionId);
  const existingUser = await prisma.user.findUnique({ where: { email }, include: { profile: true } });
  if (existingUser) return ensureProfileForUser(existingUser);
  if (!await canCreateCookieGuest(sessionId)) return null;
  const user = await upsertWithConflictRetry(() => prisma.user.upsert({
    where: { email },
    update: {},
    create: {
      name: getGuestPlaceholderName(),
      email,
      demo: true,
    },
  }));

  return ensureProfileForUser(user);
}

async function ensureProfileForUser<T extends { id: string; profile?: UserProfile | null }>(user: T | null) {
  if (!user) return null;
  if (user.profile) return { ...user, profile: user.profile };

  const profile = await upsertWithConflictRetry(() => prisma.userProfile.upsert({
    where: { userId: user.id },
    create: {
      userId: user.id,
      age: defaultProfileSettings.age ?? null,
      heightCm: defaultProfileSettings.heightCm ?? null,
      weightLbs: defaultProfileSettings.weightLbs ?? null,
      goal: defaultProfileSettings.goal,
      activityLevel: defaultProfileSettings.activityLevel,
      dailyCalorieGoal: defaultProfileSettings.dailyCalorieGoal,
      proteinGoal: defaultProfileSettings.proteinGoal,
      aiPreferenceNotes: defaultProfileSettings.nutritionPreferences ?? null,
    },
    update: {},
  }));
  return { ...user, profile };
}

async function getOrCreateGuestUserId() {
  const sessionId = await readGuestSessionId();
  if (!sessionId) {
    return null;
  }

  const email = buildGuestUserEmail(sessionId);
  const existingUser = await prisma.user.findUnique({ where: { email }, select: { id: true } });
  if (existingUser) return existingUser;
  if (!await canCreateCookieGuest(sessionId)) return null;
  return upsertWithConflictRetry(() => prisma.user.upsert({
    where: { email },
    update: {},
    create: {
      name: getGuestPlaceholderName(),
      email,
      demo: true,
    },
    select: { id: true },
  }));
}

async function canCreateCookieGuest(sessionId: string) {
  if (!/^[\da-f]{8}(?:-[\da-f]{4}){3}-[\da-f]{12}$/i.test(sessionId)) return false;
  return !(await limitRequest(await headers(), 'guest'));
}

export async function getCurrentUserWithProfile() {
  if (!hasDatabaseConnectionString()) {
    return buildLocalMockUserWithProfile();
  }

  const nativeSessionUser = await getUserForNativeSessionToken(await readNativeSessionToken());
  if (nativeSessionUser) {
    return ensureProfileForUser(nativeSessionUser);
  }

  const guestUser = await getOrCreateGuestUserWithProfile();
  if (guestUser) {
    return guestUser;
  }

  return null;
}

export async function getCurrentUserId() {
  if (!hasDatabaseConnectionString()) {
    return 'local-demo-user';
  }

  const nativeSessionUser = await getUserForNativeSessionToken(await readNativeSessionToken());
  if (nativeSessionUser) {
    return nativeSessionUser.id;
  }

  const guestUser = await getOrCreateGuestUserId();
  if (guestUser) {
    return guestUser.id;
  }

  return null;
}
