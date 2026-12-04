import { Prisma } from '@prisma/client';
import { NextResponse } from 'next/server';
import { z } from 'zod';

import { getCurrentUserWithProfile, hasDatabaseConnectionString } from '@/lib/current-user';
import { getAdaptiveState, runAdaptiveCheckIn } from '@/lib/adaptive-targets/service';
import { noProfileResponse, toAdaptiveUser } from '@/lib/adaptive-targets/route-helpers';
import { logWriteFailure } from '@/lib/persistence';
import { boundedJson, bodyErrorResponse } from '@/lib/rate-limit/body';
import { limits } from '@/lib/rate-limit/config';
import { guardRoute } from '@/lib/rate-limit/route';
import { getRequestToday } from '@/lib/request-day';

const requestSchema = z.object({
  /** Average daily active energy from Apple Health over the last 3 weeks. Optional and never stored. */
  averageActiveEnergyKcal: z.number().min(0).max(5000).nullable().optional(),
  /** Run now even if a week hasn't passed. Still at most once a day. */
  force: z.boolean().optional(),
});

export async function POST(request: Request) {
  const limited = await guardRoute(request, 'write');
  if (limited) return limited;
  try {
    const user = toAdaptiveUser(await getCurrentUserWithProfile());
    if (!user) return noProfileResponse();
    if (!hasDatabaseConnectionString()) {
      return NextResponse.json({ error: 'Adaptive targets need a live backend.' }, { status: 503 });
    }
    const options = requestSchema.parse(await boundedJson(request, limits.writeBody));
    const today = await getRequestToday();
    try {
      const outcome = await runAdaptiveCheckIn(user, today, options);
      return NextResponse.json(outcome);
    } catch (error) {
      // Two check-ins raced on the same day: the other one won, so report it instead of failing.
      if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002') {
        const state = await getAdaptiveState(user, today);
        return NextResponse.json({ status: 'already_checked_in', checkIn: state?.lastCheckIn ?? null, profile: state?.settings ?? null });
      }
      throw error;
    }
  } catch (error) {
    const bodyError = bodyErrorResponse(error);
    if (bodyError) return bodyError;
    logWriteFailure('adaptive.route.check-in', error);
    if (error instanceof z.ZodError) {
      return NextResponse.json({ error: 'That check-in request was not valid.' }, { status: 400 });
    }
    return NextResponse.json({ error: "We couldn't run your weekly check-in right now. Please try again." }, { status: 500 });
  }
}
