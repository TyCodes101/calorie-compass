import { cookies, headers } from 'next/headers';

import { buildGuestUserEmail, getGuestPlaceholderName, guestSessionCookieName } from '@/lib/auth-session';
import { getUserForNativeSessionToken } from '@/lib/auth/native-session';
import { prisma } from '@/lib/prisma';
import { defaultProfileSettings } from '@/lib/profile-settings';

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

/** True when Prisma rejected a write because a unique constraint (here: the guest email) already exists. */
function isUniqueConstraintError(error: unknown) {
  return typeof error === 'object' && error !== null && (error as { code?: unknown }).code === 'P2002';
}

/**
 * Pages load several things in parallel (e.g. history + favorites), and each one may be the first to
 * create the guest user for a new session. The losers of that race hit the unique email constraint;
 * they just read the row the winner created instead of failing the whole render.
 */
async function createOrFetchGuest<T>(create: () => Promise<T>, fetchExisting: () => Promise<T | null>): Promise<T> {
  try {
    return await create();
  } catch (error) {
    if (!isUniqueConstraintError(error)) throw error;
    const existing = await fetchExisting();
    if (!existing) throw error;
    return existing;
  }
}

async function getOrCreateGuestUserWithProfile() {
  const sessionId = await readGuestSessionId();
  if (!sessionId) {
    return null;
  }

  const email = buildGuestUserEmail(sessionId);

  const existing = await prisma.user.findUnique({
    where: { email },
    include: { profile: true },
  });

  if (existing) {
    return existing;
  }

  const created = await createOrFetchGuest(() => prisma.user.create({
    data: {
      name: getGuestPlaceholderName(),
      email,
      demo: true,
      profile: {
        create: {
          age: defaultProfileSettings.age ?? null,
          heightCm: defaultProfileSettings.heightCm ?? null,
          weightLbs: defaultProfileSettings.weightLbs ?? null,
          goal: defaultProfileSettings.goal,
          activityLevel: defaultProfileSettings.activityLevel,
          dailyCalorieGoal: defaultProfileSettings.dailyCalorieGoal,
          proteinGoal: defaultProfileSettings.proteinGoal,
          aiPreferenceNotes: defaultProfileSettings.nutritionPreferences ?? null,
        },
      },
    },
    include: { profile: true },
  }), () => prisma.user.findUnique({ where: { email }, include: { profile: true } }));

  return ensureProfileForUser(created);
}

async function ensureProfileForUser<T extends { id: string; profile?: unknown | null }>(user: T | null) {
  if (!user || user.profile) {
    return user;
  }

  return prisma.user.update({
    where: { id: user.id },
    data: {
      profile: {
        upsert: {
          create: {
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
        },
      },
    },
    include: { profile: true },
  });
}

async function getOrCreateGuestUserId() {
  const sessionId = await readGuestSessionId();
  if (!sessionId) {
    return null;
  }

  const email = buildGuestUserEmail(sessionId);
  const existing = await prisma.user.findUnique({
    where: { email },
    select: { id: true },
  });

  if (existing) {
    return existing;
  }

  return createOrFetchGuest(() => prisma.user.create({
    data: {
      name: getGuestPlaceholderName(),
      email,
      demo: true,
    },
    select: { id: true },
  }), () => prisma.user.findUnique({ where: { email }, select: { id: true } }));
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

  return ensureProfileForUser(await prisma.user.findFirst({
    orderBy: { createdAt: 'asc' },
    include: { profile: true },
  }));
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

  const user = await prisma.user.findFirst({
    orderBy: { createdAt: 'asc' },
    select: { id: true },
  });

  return user?.id ?? null;
}
