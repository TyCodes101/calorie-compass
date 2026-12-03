import { NextResponse } from 'next/server';

import { mealAssistantRequestSchema } from '@/lib/ai/mealAssistantSchema';
import { runMealAssistant } from '@/lib/ai/runMealAssistant';
import { ApiRequestParseError, parseJsonRequest } from '@/lib/api-request';
import { getCurrentUserWithProfile } from '@/lib/current-user';
import {
  createFoodPipelineTrace,
  finishFoodPipelineTrace,
  sanitizedFoodPipelineTrace,
} from '@/lib/ai/foodPipelineTrace';
import { getFoodPipelineEnvironmentStatus } from '@/lib/ai/runtimeConfig';
import { getReusableMealLibrary } from '@/lib/reusable-meals';
import { aiLogIdentity, guardRoute } from '@/lib/rate-limit/route';
import { limits } from '@/lib/rate-limit/config';
import { apiFailure, log } from '@/lib/observability/log';

export async function POST(request: Request) {
  const trace = createFoodPipelineTrace();
  const makeResponse = (body: unknown, status = 200) => {
    finishFoodPipelineTrace(trace, {
      usedAiEstimate: trace.usedAiEstimate,
      usedMock: trace.usedMock,
      clarificationRequired: trace.clarificationRequired,
    });
    const response = NextResponse.json(body, { status });
    response.headers.set('x-macromesh-request-id', trace.requestId);
    return response;
  };

  try {
    const { message, state, context, conversationHistory } = await parseJsonRequest(
      request,
      mealAssistantRequestSchema,
      'That meal update request was incomplete. Please try again.',
      limits.assistantBody,
    );
    if (message.length > limits.mealText) {
      return makeResponse({ error: 'Keep each food description under 1,000 characters.' }, 413);
    }
    const limited = await guardRoute(request, 'ai', 4);
    if (limited) return limited;
    const [user, reusableMeals] = await Promise.all([
      getCurrentUserWithProfile(),
      getReusableMealLibrary(),
    ]);
    const toMemoryMeal = (meal: (typeof reusableMeals.favoriteMeals)[number]) => ({
      id: meal.id,
      title: meal.title,
      rawText: meal.rawText,
      mealType: meal.mealType,
      totalCalories: meal.totalCalories,
      confidenceScore: meal.confidenceScore ?? 0.82,
      lastUsedAt: meal.lastUsedAt,
      items: meal.items ?? [],
    });
    const favoriteMeals = context?.favoriteMeals?.length
      ? context.favoriteMeals
      : reusableMeals.favoriteMeals.map(toMemoryMeal);
    const recentMeals = context?.recentMeals?.length
      ? context.recentMeals
      : reusableMeals.recentMeals.map(toMemoryMeal);

    const response = await runMealAssistant({
      message,
      state: {
        ...state,
        userName: state.userName ?? user?.name ?? null,
      },
      context: {
        favoriteMeals,
        recentMeals,
        assistantMemory: context?.assistantMemory,
        nutritionPreferences: context?.nutritionPreferences ?? user?.profile?.aiPreferenceNotes ?? null,
        proteinGoal: context?.proteinGoal ?? user?.profile?.proteinGoal ?? null,
        dailyCalorieGoal: context?.dailyCalorieGoal ?? user?.profile?.dailyCalorieGoal ?? null,
        todayProtein: context?.todayProtein ?? null,
        todayCarbs: context?.todayCarbs ?? null,
        todayFat: context?.todayFat ?? null,
        todayCalories: context?.todayCalories ?? null,
        remainingProtein: context?.remainingProtein ?? null,
        remainingCarbs: context?.remainingCarbs ?? null,
        remainingFat: context?.remainingFat ?? null,
        remainingCalories: context?.remainingCalories ?? null,
        todayMealCount: context?.todayMealCount ?? null,
      },
      userPreferences: context?.nutritionPreferences ?? user?.profile?.aiPreferenceNotes ?? null,
      conversationHistory: (conversationHistory ?? []).slice(-limits.historyMessages)
        .map((entry) => ({ ...entry, text: entry.text.slice(0, limits.mealText) })),
    }, { trace });

    finishFoodPipelineTrace(trace, {
      clarificationRequired: Boolean(response.next_state.pendingClarification),
      usedAiEstimate: response.meal.items.some((item) => item.source_type === 'AI_ESTIMATE' || item.used_ai_fallback),
    });
    if (trace.openaiIntent.attempted) {
      log.info('openai.intent', { route: '/api/meal-assistant', userHash: aiLogIdentity(user?.id),
        elapsedMs: trace.openaiIntent.durationMs, outcome: trace.openaiIntent.succeeded ? 'success' : 'failed' });
    }
    const environment = getFoodPipelineEnvironmentStatus();
    const responseBody = environment.foodPipelineDebug && environment.nodeEnv !== 'production'
      ? { ...response, pipeline_debug: sanitizedFoodPipelineTrace(trace) }
      : response;
    return makeResponse(responseBody);
  } catch (error) {
    if (error instanceof ApiRequestParseError) {
      trace.failureReasons.push('invalid_request');
      return makeResponse({ error: error.message }, error.status);
    }

    trace.failureReasons.push('route_error');
    return apiFailure('/api/meal-assistant', trace.requestId);
  }
}
