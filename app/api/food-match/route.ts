import OpenAI from 'openai';

import { MACROMESH_SYSTEM_PROMPT } from './prompt';
import { normalizeParsedMealResponse } from '@/lib/ai/normalize';
import { enforceFoodTrust } from '@/lib/nutrition/trust/firewall';

const MAX_BATCH_SIZE = 15;

const model = process.env.OPENAI_FOOD_MATCH_MODEL ?? 'gpt-4o-mini';

function getOpenAIClient(apiKey: string) {
  // Bounded so a slow upstream can't hold the function until Vercel kills it.
  return new OpenAI({ apiKey, timeout: 20_000, maxRetries: 1 });
}

function sanitizedErrorSummary(error: unknown) {
  if (typeof error === 'object' && error !== null) {
    return {
      name: error instanceof Error ? error.name : 'UnknownError',
      status: 'status' in error ? Number((error as { status?: unknown }).status) || null : null,
      code: 'code' in error ? String((error as { code?: unknown }).code) : null,
    };
  }

  return { name: typeof error, status: null, code: null };
}

// ─── Types ────────────────────────────────────────────────────────────────────

interface MacroSnapshot {
  calories: number;
  protein_g: number;
  carbs_g: number;
  fat_g: number;
}

interface SystemSignal {
  type:
    | "SYNONYM_SUGGESTION"
    | "SERVING_SIZE_GAP"
    | "CATEGORY_MISMATCH"
    | "MACRO_ANOMALY"
    | "BRAND_GAP"
    | "PARSE_ERROR";
  input_term: string | null;
  suggested_canonical: string | null;
  confidence: number;
  raw_output?: string | null;
}

// source_type values:
// "usda" — matched from USDA FoodData Central
// "branded" — matched from branded product catalog
// "user" — user-created entry
// "llm_confirmed"— LLM matched at confidence >= 0.72 (prohibition enforced below)
// "parse_error" — fallback only, never a real match
interface MatchResult {
  match_id: string | null;
  match_name: string | null;
  confidence: number;
  confidence_label: "Verified" | "Matched" | "Estimated" | "Needs Review";
  source_type: "usda" | "branded" | "user" | "llm_confirmed" | "parse_error";
  serving_used: string | null;
  serving_grams: number | null;
  serving_approximated: boolean;
  preparation_assumed: string;
  flag:
    | "LOW_CONFIDENCE"
    | "AMBIGUOUS_PREPARATION"
    | "IMPLAUSIBLE_MACROS"
    | "NO_MATCH"
    | "SERVING_APPROXIMATED"
    | "USER_CONFIRMED"
    | null;
  flag_reason: string | null;
  macro_snapshot: MacroSnapshot;
  system_signal: SystemSignal | null;
}

interface BatchResponse {
  results: MatchResult[];
}

// ─── Fallback ─────────────────────────────────────────────────────────────────

function buildSafeNoMatch(reason: string): MatchResult {
  return {
    match_id: null,
    match_name: null,
    confidence: 0,
    confidence_label: "Needs Review",
    source_type: "parse_error",
    serving_used: null,
    serving_grams: null,
    serving_approximated: false,
    preparation_assumed: "unknown",
    flag: "NO_MATCH",
    flag_reason: reason,
    macro_snapshot: {
      calories: 0,
      protein_g: 0,
      carbs_g: 0,
      fat_g: 0,
    },
    system_signal: {
      type: "PARSE_ERROR",
      input_term: null,
      suggested_canonical: null,
      confidence: 0,
      raw_output: null,
    },
  };
}

function enforceMatchResultTrust<T extends MatchResult>(result: T, userText: string): T {
  if (!result.match_name) return result;
  const servingMatch = (result.serving_used ?? '1 serving').match(/^\s*(\d+(?:\.\d+)?)\s*(.*)$/);
  const guarded = enforceFoodTrust(normalizeParsedMealResponse({
    needs_clarification: false,
    clarifying_question: null,
    meal_type: 'lunch',
    confidence_score: result.confidence,
    items: [{
      food_name: result.match_name,
      quantity: servingMatch ? Number(servingMatch[1]) : 1,
      unit: servingMatch?.[2]?.trim() || 'serving',
      calories: result.macro_snapshot.calories,
      protein: result.macro_snapshot.protein_g,
      carbs: result.macro_snapshot.carbs_g,
      fat: result.macro_snapshot.fat_g,
      confidence_label: result.confidence_label,
      source_type: result.source_type === 'llm_confirmed' ? 'AI_ESTIMATE' : 'GENERIC_REFERENCE',
      source_name: result.source_type,
      sourceId: result.match_id,
      normalizedGrams: result.serving_grams,
      is_trusted: result.confidence_label === 'Verified' || result.confidence_label === 'Matched',
      notes: result.flag_reason,
    }],
  }), { userText });
  const item = guarded.items[0];
  if (!item) {
    return {
      ...result,
      match_id: null,
      match_name: null,
      confidence: 0,
      confidence_label: 'Needs Review',
      source_type: 'parse_error',
      serving_used: null,
      serving_grams: null,
      flag: 'NO_MATCH',
      flag_reason: guarded.clarifying_question ?? 'The exact food match could not be confirmed.',
      macro_snapshot: { calories: 0, protein_g: 0, carbs_g: 0, fat_g: 0 },
      system_signal: {
        type: 'PARSE_ERROR', input_term: null, suggested_canonical: null,
        confidence: 0, raw_output: null,
      },
    } as T;
  }
  return {
    ...result,
    confidence_label: item?.confidence_label ?? result.confidence_label,
    flag_reason: item?.review_reason ?? result.flag_reason,
    ...(item?.review_reason ? { review_reason: item.review_reason } : {}),
    ...(item?.trust_violations ? { trust_violations: item.trust_violations } : {}),
  } as T;
}

function enforceMatchPayloadTrust(payload: unknown, userText: string): unknown {
  if (payload && typeof payload === 'object' && 'results' in payload && Array.isArray(payload.results)) {
    const envelope = payload as { results: unknown[] };
    return { ...envelope, results: envelope.results.map((result) => enforceMatchPayloadTrust(result, userText)) };
  }
  if (payload && typeof payload === 'object' && 'match_name' in payload && 'macro_snapshot' in payload) {
    return enforceMatchResultTrust(payload as MatchResult, userText);
  }
  return payload;
}

// ─── Core match call ──────────────────────────────────────────────────────────

async function runMatch(payload: unknown): Promise<MatchResult | BatchResponse> {
  let rawOutput = "";

  try {
    const apiKey = process.env.OPENAI_API_KEY;
    if (!apiKey) return buildSafeNoMatch('Missing OPENAI_API_KEY');

    const client = getOpenAIClient(apiKey);

    const completion = await client.chat.completions.create({
      model,
      temperature: 0,
      max_tokens: 1000,
      response_format: { type: 'json_object' },
      messages: [
        {
          role: 'system',
          content: MACROMESH_SYSTEM_PROMPT,
        },
        {
          role: 'user',
          content: JSON.stringify(payload),
        },
      ],
    });

    rawOutput = completion.choices[0]?.message?.content ?? '';

    const cleaned = rawOutput
      .replace(/^```(?:json)?\n?/i, "")
      .replace(/\n?```$/i, "")
      .trim();

    return JSON.parse(cleaned) as MatchResult | BatchResponse;
  } catch (err) {
    console.error("[food-match] runMatch error:", sanitizedErrorSummary(err));
    return buildSafeNoMatch("LLM output parse failure");
  }
}

// ─── Route handler ────────────────────────────────────────────────────────────

export async function POST(req: Request): Promise<Response> {
  try {
    const payload = await req.json();
    const userText = typeof payload?.query === 'string'
      ? payload.query
      : typeof payload?.food === 'string'
        ? payload.food
        : Array.isArray(payload?.batch)
          ? payload.batch.map((entry: { query?: string; food?: string; name?: string }) => entry.query ?? entry.food ?? entry.name ?? '').join(', ')
          : '';

    const isBatch = Array.isArray(payload?.batch) && payload.batch.length > 0;

    if (isBatch && payload.batch.length > MAX_BATCH_SIZE) {
      const chunks: unknown[][] = [];
      for (let i = 0; i < payload.batch.length; i += MAX_BATCH_SIZE) {
        chunks.push(payload.batch.slice(i, i + MAX_BATCH_SIZE));
      }

      const allResults: MatchResult[] = [];

      for (let chunkIndex = 0; chunkIndex < chunks.length; chunkIndex++) {
        const chunkPayload = { ...payload, batch: chunks[chunkIndex] };
        const chunkResult = await runMatch(chunkPayload);

        const chunkResults: MatchResult[] =
          "results" in chunkResult
            ? chunkResult.results
            : [chunkResult as MatchResult];

        if (chunkIndex === 0 && chunkResults.length > 0) {
          chunkResults[0] = {
            ...chunkResults[0],
            system_signal: {
              type: "PARSE_ERROR",
              input_term: "batch_size",
              suggested_canonical: null,
              confidence: 0,
              raw_output: null,
            },
          };
        }

        allResults.push(...chunkResults);
      }

      return Response.json(enforceMatchPayloadTrust({ results: allResults }, userText));
    }

    const result = await runMatch(payload);
    return Response.json(enforceMatchPayloadTrust(result, userText));
  } catch (err) {
    console.error("[food-match] route handler error:", sanitizedErrorSummary(err));
    return Response.json(buildSafeNoMatch("Route handler error"), {
      status: 500,
    });
  }
}
