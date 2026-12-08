import type {
  BenchmarkStatus,
  ErrorCategory,
  ModelMetrics,
  ModelResult,
  ModelSnapshot,
  ResultError,
  ResultStatus,
} from './types';

export const TIMED_OUT_AFTER_FIRST_TOKEN_MS = 3000;

const TIMED_OUT_WORD_TARGET = 240;
const FAILURE_RATE = 0.05;
const TIMEOUT_RATE = 0.03;
const EMPTY_RESPONSE_RATE = 0.02;
const USAGE_MISSING_RATE = 0.04;
const PROMPT_OVERHEAD_TOKENS = 42;
const TOKENS_PER_WORD = 1.3;
const FAILURE_CATEGORIES: ErrorCategory[] = ['rate_limit', 'rate_limit', 'network', 'provider', 'auth'];

const ERROR_MESSAGES: Record<ErrorCategory, string> = {
  auth: 'The provider rejected the credential (HTTP 401). Check the configured environment variable.',
  rate_limit: 'The provider rate limit was reached (HTTP 429). No automatic retry was made.',
  timeout: 'The request exceeded the configured timeout while streaming.',
  network: 'The connection to the provider closed before the response completed.',
  provider: 'The provider returned a server error (HTTP 500).',
  interrupted: 'The comparison was interrupted before this model could finish.',
};

const RESPONSE_SENTENCES = [
  'Start by defining the decision you need to make, then compare each option against the constraints that matter most.',
  'Latency and cost usually pull in opposite directions, so measure both on the same prompt before committing to a model.',
  'A smaller model is often enough for classification and extraction, while long reasoning tasks justify the larger tier.',
  'Keep the prompt identical across providers so that differences in the output reflect the models rather than the wording.',
  'Track failures separately from slow answers, because a timeout is a reliability problem even when the eventual text is good.',
  'Record token usage for every attempt so that pricing changes can be replayed against historical workloads later.',
  'When a provider reports its own cost, compare it with the estimate from your price table and investigate large gaps.',
  'The first token arrives sooner on lighter models, which makes them a better fit for interactive, streamed experiences.',
];

export interface PriceRate {
  inputUsdPerMillion: number;
  outputUsdPerMillion: number;
}

export type PlanOverride =
  | { outcome: 'succeeded' }
  | { outcome: 'failed'; category: ErrorCategory }
  | { outcome: 'timed_out' };

/** A deterministic script for one model's request. Durations are relative to that request's start. */
export interface ModelPlan {
  resultId: string;
  modelId: string;
  snapshot: ModelSnapshot;
  pricing: PriceRate;
  startDelayMs: number;
  outcome: 'succeeded' | 'failed' | 'timed_out';
  error: ResultError | null;
  failAtMs: number;
  ttftMs: number;
  tokensPerSecond: number;
  words: string[];
  inputTokens: number | null;
  providerReportedCostUsd: number | null;
}

export interface PlanInput {
  resultId: string;
  modelId: string;
  snapshot: ModelSnapshot;
  pricing: PriceRate;
  providerReportsCost: boolean;
  prompt: string;
  random: () => number;
  override?: PlanOverride;
}

const EMPTY_METRICS: ModelMetrics = {
  ttftMs: null,
  totalMs: null,
  genTokensPerSecond: null,
  inputTokens: null,
  outputTokens: null,
  costUsd: null,
  providerReportedCostUsd: null,
};

export function costFor(inputTokens: number, outputTokens: number, pricing: PriceRate): number {
  return (inputTokens * pricing.inputUsdPerMillion + outputTokens * pricing.outputUsdPerMillion) / 1_000_000;
}

export function createModelPlan(input: PlanInput): ModelPlan {
  const { random, prompt } = input;
  const { outcome, error } = resolveOutcome(input.override, random);
  const words = buildWords(outcome, random);
  const inputTokens = random() < USAGE_MISSING_RATE ? null : estimateTokens(prompt) + PROMPT_OVERHEAD_TOKENS;
  const estimatedCost = inputTokens === null ? null : costFor(inputTokens, words.length, input.pricing);
  const providerReportedCostUsd =
    input.providerReportsCost && outcome === 'succeeded' && estimatedCost !== null
      ? estimatedCost * (0.98 + random() * 0.04)
      : null;

  return {
    resultId: input.resultId,
    modelId: input.modelId,
    snapshot: input.snapshot,
    pricing: input.pricing,
    startDelayMs: Math.round(random() * 150),
    outcome,
    error,
    failAtMs: Math.round(200 + random() * 700),
    ttftMs: Math.round(250 + random() * 1150),
    tokensPerSecond: Math.round((25 + random() * 85) * 10) / 10,
    words,
    inputTokens,
    providerReportedCostUsd,
  };
}

export function resultAt(plan: ModelPlan, elapsedMs: number): ModelResult {
  const requestElapsedMs = elapsedMs - plan.startDelayMs;
  if (requestElapsedMs < 0) return buildResult(plan, 'queued', '', EMPTY_METRICS, null);
  if (requestElapsedMs >= requestDurationMs(plan)) return terminalResultFor(plan);

  const emittedTokens = tokensEmittedBy(plan, requestElapsedMs);
  if (emittedTokens === 0) return buildResult(plan, 'running', '', EMPTY_METRICS, null);

  return buildResult(
    plan,
    'streaming',
    plan.words.slice(0, emittedTokens).join(' '),
    { ...EMPTY_METRICS, ttftMs: plan.ttftMs },
    null,
  );
}

export function benchmarkStatusFor(results: ModelResult[]): BenchmarkStatus {
  if (results.some(result => !isTerminalStatus(result.status))) return 'running';
  const succeeded = results.filter(result => result.status === 'succeeded').length;
  if (succeeded === results.length) return 'succeeded';
  return succeeded === 0 ? 'failed' : 'partial';
}

export function isTerminalStatus(status: ResultStatus): boolean {
  return status === 'succeeded' || status === 'failed' || status === 'timed_out';
}

function resolveOutcome(
  override: PlanOverride | undefined,
  random: () => number,
): { outcome: ModelPlan['outcome']; error: ResultError | null } {
  if (override?.outcome === 'failed') return { outcome: 'failed', error: errorFor(override.category) };
  if (override?.outcome === 'timed_out') return { outcome: 'timed_out', error: errorFor('timeout') };
  if (override?.outcome === 'succeeded') return { outcome: 'succeeded', error: null };

  const roll = random();
  if (roll < FAILURE_RATE) {
    const category = pickOne(FAILURE_CATEGORIES, random);
    return { outcome: 'failed', error: errorFor(category) };
  }
  if (roll < FAILURE_RATE + TIMEOUT_RATE) return { outcome: 'timed_out', error: errorFor('timeout') };
  return { outcome: 'succeeded', error: null };
}

function buildWords(outcome: ModelPlan['outcome'], random: () => number): string[] {
  if (outcome === 'failed') return [];

  let targetWords = TIMED_OUT_WORD_TARGET;
  if (outcome === 'succeeded') {
    targetWords = random() < EMPTY_RESPONSE_RATE ? 0 : 40 + Math.floor(random() * 160);
  }

  const words: string[] = [];
  while (words.length < targetWords) {
    const sentence = pickOne(RESPONSE_SENTENCES, random);
    words.push(...sentence.split(' '));
  }
  return words.slice(0, targetWords);
}

function pickOne<T>(items: readonly T[], random: () => number): T {
  const item = items[Math.floor(random() * items.length)];
  if (item === undefined) throw new Error('Cannot pick from an empty list');
  return item;
}

function errorFor(category: ErrorCategory): ResultError {
  return { category, message: ERROR_MESSAGES[category] };
}

function estimateTokens(prompt: string): number {
  const words = prompt.split(/\s+/).filter(Boolean).length;
  return Math.ceil(words * TOKENS_PER_WORD);
}

function requestDurationMs(plan: ModelPlan): number {
  switch (plan.outcome) {
    case 'failed':
      return plan.failAtMs;
    case 'timed_out':
      return plan.ttftMs + TIMED_OUT_AFTER_FIRST_TOKEN_MS;
    case 'succeeded':
      return plan.ttftMs + (plan.words.length / plan.tokensPerSecond) * 1000;
  }
}

function tokensEmittedBy(plan: ModelPlan, requestElapsedMs: number): number {
  if (plan.outcome === 'failed' || requestElapsedMs < plan.ttftMs) return 0;
  const generated = Math.floor(((requestElapsedMs - plan.ttftMs) / 1000) * plan.tokensPerSecond) + 1;
  return Math.min(generated, plan.words.length);
}

function terminalResultFor(plan: ModelPlan): ModelResult {
  const durationMs = requestDurationMs(plan);

  switch (plan.outcome) {
    case 'succeeded': {
      const outputTokens = plan.words.length;
      const genTokensPerSecond = outputTokens > 0 ? outputTokens / ((durationMs - plan.ttftMs) / 1000) : 0;
      const costUsd = plan.inputTokens === null ? null : costFor(plan.inputTokens, outputTokens, plan.pricing);
      return buildResult(
        plan,
        'succeeded',
        plan.words.join(' '),
        {
          ttftMs: plan.ttftMs,
          totalMs: durationMs,
          genTokensPerSecond,
          inputTokens: plan.inputTokens,
          outputTokens,
          costUsd,
          providerReportedCostUsd: plan.providerReportedCostUsd,
        },
        null,
      );
    }
    case 'failed':
      return buildResult(plan, 'failed', '', { ...EMPTY_METRICS, totalMs: durationMs, outputTokens: 0 }, plan.error);
    case 'timed_out': {
      const outputTokens = tokensEmittedBy(plan, durationMs);
      return buildResult(
        plan,
        'timed_out',
        plan.words.slice(0, outputTokens).join(' '),
        { ...EMPTY_METRICS, ttftMs: plan.ttftMs, totalMs: durationMs, outputTokens },
        plan.error,
      );
    }
  }
}

function buildResult(
  plan: ModelPlan,
  status: ResultStatus,
  responseText: string,
  metrics: ModelMetrics,
  error: ResultError | null,
): ModelResult {
  return {
    id: plan.resultId,
    modelId: plan.modelId,
    snapshot: plan.snapshot,
    status,
    responseText,
    metrics,
    error,
  };
}
