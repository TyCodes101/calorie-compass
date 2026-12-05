/**
 * Request options that differ by model family.
 *
 * GPT-5 and GPT-6 models reason before answering unless told not to. Reasoning tokens bill as
 * output and add seconds, and none of our calls (split a meal into foods, rewrite a reply) need
 * it, so reasoning is off by default (`reasoning_effort: "none"`, which GPT-6 Luna accepts).
 * Temperature is only accepted on these models when reasoning is off, and `seed` is not part of
 * their documented parameters, so both are sent only where they are supported.
 */
type Env = Record<string, string | undefined>;
type Effort = 'none' | 'minimal' | 'low' | 'medium' | 'high';

export function isReasoningModel(model: string) {
  return /^(?:gpt-5|gpt-6|o\d)/i.test(model.trim());
}

// Trial 1 with reasoning off logged 2 confidently wrong meals of 144 (egg whites as "fat added",
// a whole-milk Greek yogurt cup) where gpt-4.1-mini logs 0. Trial 2 lets the model reason briefly.
const DEFAULT_EFFORT: Effort = 'low';

export function reasoningEffort(env: Env = process.env): Effort {
  const value = env.OPENAI_REASONING_EFFORT?.trim().toLowerCase();
  return value && /^(?:none|minimal|low|medium|high)$/.test(value) ? value as Effort : DEFAULT_EFFORT;
}

export function modelSamplingOptions(model: string, sampling: { temperature?: number; seed?: number }, env: Env = process.env) {
  if (!isReasoningModel(model)) return sampling;
  const effort = reasoningEffort(env);
  return {
    reasoning_effort: effort,
    ...(effort === 'none' && sampling.temperature !== undefined ? { temperature: sampling.temperature } : {}),
  };
}
