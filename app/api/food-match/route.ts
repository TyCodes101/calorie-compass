import OpenAI from 'openai';

import { MACROMESH_SYSTEM_PROMPT } from './prompt';
import { apiFailure, log } from '@/lib/observability/log';
import { measuredCompletion } from '@/lib/observability/openai';
import { BoundedBodyError, bodyErrorResponse, boundedJson, capFoodMatchText } from '@/lib/rate-limit/body';
import { limits } from '@/lib/rate-limit/config';
import { accountForLimit, aiLogIdentity, guardRoute } from '@/lib/rate-limit/route';
import { getServerOpenAIApiKey } from '@/lib/ai/openaiConfig';
import { hasImpossibleMacros } from '@/lib/nutrition/trust/macroCheck';

const MAX_BATCH_SIZE = 15;

const model = process.env.OPENAI_FOOD_MATCH_MODEL ?? 'gpt-4o-mini';

function getOpenAIClient(apiKey: string) {
  // Bounded so a slow upstream can't hold the function until Vercel kills it.
  return new OpenAI({ apiKey, timeout: 20_000, maxRetries: 0 });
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

// Exit check: numbers that can't come from their own macros are never Verified or Matched.
function finalizeMatch(result: MatchResult): MatchResult {
  const macros = result.macro_snapshot;
  if (!macros || !['Verified', 'Matched'].includes(result.confidence_label)) return result;
  if (!hasImpossibleMacros({ calories: macros.calories, protein: macros.protein_g, carbs: macros.carbs_g, fat: macros.fat_g })) return result;
  return { ...result, confidence_label: 'Needs Review', flag: 'IMPLAUSIBLE_MACROS', flag_reason: "These label numbers don't add up." };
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

// ─── Core match call ──────────────────────────────────────────────────────────

async function runMatch(payload: unknown, userHash: string | null): Promise<MatchResult | BatchResponse> {
  let rawOutput = "";

  try {
    const apiKey = getServerOpenAIApiKey();
    if (!apiKey) return buildSafeNoMatch('Food matching is currently unavailable.');

    const client = getOpenAIClient(apiKey);

    const completion = await measuredCompletion('/api/food-match', model, userHash, () => client.chat.completions.create({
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
    }));

    rawOutput = completion.choices[0]?.message?.content ?? '';

    const cleaned = rawOutput
      .replace(/^```(?:json)?\n?/i, "")
      .replace(/\n?```$/i, "")
      .trim();

    return JSON.parse(cleaned) as MatchResult | BatchResponse;
  } catch {
    log.warn('food_match.result_unavailable', { route: '/api/food-match' });
    return buildSafeNoMatch("LLM output parse failure");
  }
}

// ─── Route handler ────────────────────────────────────────────────────────────

export async function POST(req: Request): Promise<Response> {
  try {
    const input = await boundedJson(req, limits.foodMatchBody);
    capFoodMatchText(input);
    if (!input || typeof input !== 'object' || Array.isArray(input)) {
      throw new BoundedBodyError(400, 'That food request was incomplete.');
    }
    const payload = input as { batch?: unknown[] };
    if (Array.isArray(payload.batch) && payload.batch.length > MAX_BATCH_SIZE * 2) {
      throw new BoundedBodyError(413, 'Send up to 30 foods at a time.');
    }
    const limited = await guardRoute(req, 'ai', Math.max(1, Math.ceil((payload.batch?.length ?? 0) / MAX_BATCH_SIZE)));
    if (limited) return limited;
    const userHash = aiLogIdentity(await accountForLimit(req));

    if (Array.isArray(payload.batch) && payload.batch.length > MAX_BATCH_SIZE) {
      const chunks: unknown[][] = [];
      for (let i = 0; i < payload.batch.length; i += MAX_BATCH_SIZE) {
        chunks.push(payload.batch.slice(i, i + MAX_BATCH_SIZE));
      }

      const allResults: MatchResult[] = [];

      for (let chunkIndex = 0; chunkIndex < chunks.length; chunkIndex++) {
        const chunkPayload = { ...payload, batch: chunks[chunkIndex] };
        const chunkResult = await runMatch(chunkPayload, userHash);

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

      return Response.json({ results: allResults.map(finalizeMatch) });
    }

    const result = await runMatch(payload, userHash);
    return Response.json('results' in result ? { results: result.results.map(finalizeMatch) } : finalizeMatch(result));
  } catch (error) {
    return bodyErrorResponse(error) ?? apiFailure('/api/food-match');
  }
}
