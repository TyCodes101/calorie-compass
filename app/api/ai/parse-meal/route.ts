import { NextResponse } from 'next/server';
import { z } from 'zod';

import { parseMealText } from '@/lib/ai/openai';
import { parsedFoodItemSchema } from '@/lib/ai/types';
import { getCurrentUserWithProfile } from '@/lib/current-user';

const requestSchema = z.object({
  text: z.string().min(3),
  mealType: z.enum(['breakfast', 'lunch', 'dinner', 'snack']).optional(),
  barcode: z.string().min(8).max(14).optional(),
  nutritionLabel: z
    .object({
      name: z.string().nullable().optional(),
      servingQuantity: z.number().nonnegative().nullable().optional(),
      servingUnit: z.string().nullable().optional(),
      calories: z.number().nonnegative(),
      protein: z.number().nonnegative().nullable().optional(),
      carbs: z.number().nonnegative().nullable().optional(),
      fat: z.number().nonnegative().nullable().optional(),
      fiber: z.number().nonnegative().nullable().optional(),
      sugar: z.number().nonnegative().nullable().optional(),
      sodium: z.number().nonnegative().nullable().optional(),
    })
    .optional(),
  conversation: z
    .object({
      mode: z.enum(['new', 'clarification', 'correction']).optional(),
      previousMealText: z.string().nullable().optional(),
      correctionText: z.string().nullable().optional(),
      currentItems: z.array(parsedFoodItemSchema).optional(),
    })
    .optional(),
});

export async function POST(request: Request) {
  if (request.headers.get('x-macromesh-ai-consent') === 'denied') {
    return NextResponse.json({
      code: 'AI_CONSENT_REQUIRED',
      message: 'Turn on AI meal logging in Profile, or log with food search or Quick Add.',
    });
  }

  try {
    const body = await request.json();
    const { text, mealType, barcode, nutritionLabel, conversation } = requestSchema.parse(body);
    const user = await getCurrentUserWithProfile();
    const parsed = await parseMealText(Array.from(text).slice(0, 1000).join(''), mealType, {
      barcode,
      nutritionLabel,
      userPreferences: user?.profile?.aiPreferenceNotes ?? null,
      conversation,
    });
    return NextResponse.json(parsed);
  } catch (error) {
    console.error('[parse-meal] request_failed', {
      errorName: error instanceof Error ? error.name : 'UnknownError',
    });
    return NextResponse.json(
      {
        error: 'We could not estimate that meal right now. Please try again.',
      },
      { status: 500 }
    );
  }
}
