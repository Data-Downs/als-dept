/** Adds up what the model calls behind one generation used, and what that cost. */
export interface GenerationUsage {
  calls: number;
  inputTokens: number;
  /** The system prompt is cached: written on one call, read back on those soon after. */
  cacheWriteTokens: number;
  cacheReadTokens: number;
  outputTokens: number;
}

export interface GenerationCost extends GenerationUsage {
  model: string;
  costUsd: number;
}

export const GENERATION_MODEL = "claude-sonnet-4-6";

// Anthropic's list price for GENERATION_MODEL; change both together.
const USD_PER_MILLION_TOKENS = { input: 3, cacheWrite: 3.75, cacheRead: 0.3, output: 15 };

export const newUsage = (): GenerationUsage => ({
  calls: 0,
  inputTokens: 0,
  cacheWriteTokens: 0,
  cacheReadTokens: 0,
  outputTokens: 0,
});

export function recordUsage(
  usage: GenerationUsage | undefined,
  metadata: Record<string, unknown> | undefined,
): void {
  if (!usage) return;
  usage.calls += 1;
  usage.inputTokens += Number(metadata?.inputTokens ?? 0);
  usage.cacheWriteTokens += Number(metadata?.cacheCreationInputTokens ?? 0);
  usage.cacheReadTokens += Number(metadata?.cacheReadInputTokens ?? 0);
  usage.outputTokens += Number(metadata?.outputTokens ?? 0);
}

export function costOf(usage: GenerationUsage): GenerationCost {
  const dollars =
    (usage.inputTokens * USD_PER_MILLION_TOKENS.input +
      usage.cacheWriteTokens * USD_PER_MILLION_TOKENS.cacheWrite +
      usage.cacheReadTokens * USD_PER_MILLION_TOKENS.cacheRead +
      usage.outputTokens * USD_PER_MILLION_TOKENS.output) /
    1_000_000;
  return { ...usage, model: GENERATION_MODEL, costUsd: Math.round(dollars * 10000) / 10000 };
}
