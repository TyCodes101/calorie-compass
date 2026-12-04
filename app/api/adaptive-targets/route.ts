import { NextResponse } from 'next/server';
import { z } from 'zod';

import { getCurrentUserWithProfile, hasDatabaseConnectionString } from '@/lib/current-user';
import { getAdaptiveState } from '@/lib/adaptive-targets/service';
import { noProfileResponse, toAdaptiveUser } from '@/lib/adaptive-targets/route-helpers';
import { logWriteFailure } from '@/lib/persistence';
import { prisma } from '@/lib/prisma';
import { boundedJson, bodyErrorResponse } from '@/lib/rate-limit/body';
import { limits } from '@/lib/rate-limit/config';
import { guardRoute } from '@/lib/rate-limit/route';
import { getRequestToday } from '@/lib/request-day';

const patchSchema = z
  .object({
    enabled: z.boolean().optional(),
    goalWeightLbs: z.number().min(50).max(1000).nullable().optional(),
    weeklyRateLbs: z.number().min(0).max(2).nullable().optional(),
  })
  .refine((payload) => Object.keys(payload).length > 0, { message: 'At least one setting is required.' });

export async function GET() {
  try {
    const user = toAdaptiveUser(await getCurrentUserWithProfile());
    if (!user) return noProfileResponse();
    if (!hasDatabaseConnectionString()) {
      return NextResponse.json({ error: 'Adaptive targets need a live backend.' }, { status: 503 });
    }
    const state = await getAdaptiveState(user, await getRequestToday());
    return NextResponse.json(state);
  } catch (error) {
    logWriteFailure('adaptive.route.get', error);
    return NextResponse.json({ error: "We couldn't load your targets right now. Please try again." }, { status: 500 });
  }
}

export async function PATCH(request: Request) {
  const limited = await guardRoute(request, 'write');
  if (limited) return limited;
  try {
    const user = toAdaptiveUser(await getCurrentUserWithProfile());
    if (!user) return noProfileResponse();
    if (!hasDatabaseConnectionString()) {
      return NextResponse.json({ error: 'Adaptive targets need a live backend.' }, { status: 503 });
    }
    const patch = patchSchema.parse(await boundedJson(request, limits.writeBody));
    const profile = await prisma.userProfile.update({
      where: { userId: user.id },
      data: {
        ...(patch.enabled === undefined ? {} : { adaptiveTargetsEnabled: patch.enabled }),
        ...(patch.goalWeightLbs === undefined ? {} : { goalWeightLbs: patch.goalWeightLbs }),
        ...(patch.weeklyRateLbs === undefined ? {} : { weeklyRateLbs: patch.weeklyRateLbs }),
      },
    });
    const state = await getAdaptiveState({ id: user.id, profile }, await getRequestToday());
    return NextResponse.json(state);
  } catch (error) {
    const bodyError = bodyErrorResponse(error);
    if (bodyError) return bodyError;
    logWriteFailure('adaptive.route.patch', error);
    if (error instanceof z.ZodError) {
      return NextResponse.json({ error: 'Check your goal weight and weekly pace, then try again.' }, { status: 400 });
    }
    return NextResponse.json({ error: "We couldn't save that right now. Please try again." }, { status: 500 });
  }
}
