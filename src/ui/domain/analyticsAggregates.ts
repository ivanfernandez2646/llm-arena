import { dayOf } from './dates';
import { isTerminalStatus } from './runSimulation';
import { isNumber, mean, percentile, sum } from './statistics';
import type { Benchmark, ErrorCategory, ModelMetrics, ResultStatus } from './types';

export interface Attempt {
  benchmarkId: string;
  day: string;
  modelId: string;
  modelLabel: string;
  providerId: string;
  providerName: string;
  status: ResultStatus;
  errorCategory: ErrorCategory | null;
  metrics: ModelMetrics;
}

export interface AnalyticsFilter {
  fromDay: string;
  toDay: string;
  providerId: string;
  modelId: string;
}

export interface LatencySummary {
  mean: number | null;
  p50: number | null;
  p95: number | null;
  sampleCount: number;
  missingCount: number;
}

export interface TotalSummary {
  total: number | null;
  sampleCount: number;
  missingCount: number;
}

export interface ModelAggregate {
  modelId: string;
  modelLabel: string;
  providerName: string;
  attempts: number;
  succeeded: number;
  failed: number;
  timedOut: number;
  rateLimited: number;
  successRate: number | null;
  errorRate: number | null;
  timeoutRate: number | null;
  rateLimitRate: number | null;
  ttft: LatencySummary;
  totalTime: LatencySummary;
  tokensPerSecond: LatencySummary;
  inputTokens: TotalSummary;
  outputTokens: TotalSummary;
  knownCost: TotalSummary;
  meanCostPerSuccess: { value: number | null; sampleCount: number };
}

type MetricPicker = (metrics: ModelMetrics) => number | null;

/** Only finished attempts enter analytics; running results are not yet measurements. */
export function flattenAttempts(benchmarks: Benchmark[]): Attempt[] {
  return benchmarks.flatMap(benchmark =>
    benchmark.results
      .filter(result => isTerminalStatus(result.status))
      .map(result => ({
        benchmarkId: benchmark.id,
        day: dayOf(benchmark.createdAt),
        modelId: result.modelId,
        modelLabel: result.snapshot.displayName,
        providerId: result.snapshot.providerId,
        providerName: result.snapshot.providerName,
        status: result.status,
        errorCategory: result.error?.category ?? null,
        metrics: result.metrics,
      })),
  );
}

export function isDateRangeValid(filter: AnalyticsFilter): boolean {
  return !filter.fromDay || !filter.toDay || filter.fromDay <= filter.toDay;
}

export function filterAttempts(attempts: Attempt[], filter: AnalyticsFilter): Attempt[] {
  return attempts.filter(
    attempt =>
      (!filter.fromDay || attempt.day >= filter.fromDay) &&
      (!filter.toDay || attempt.day <= filter.toDay) &&
      (!filter.providerId || attempt.providerId === filter.providerId) &&
      (!filter.modelId || attempt.modelId === filter.modelId),
  );
}

export function aggregateByModel(attempts: Attempt[]): ModelAggregate[] {
  const groups = new Map<string, Attempt[]>();
  for (const attempt of attempts) {
    const group = groups.get(attempt.modelId);
    if (group) group.push(attempt);
    else groups.set(attempt.modelId, [attempt]);
  }

  return [...groups.values()]
    .flatMap(group => {
      const [first] = group;
      return first ? [aggregateGroup(first, group)] : [];
    })
    .sort((a, b) => b.attempts - a.attempts);
}

function aggregateGroup(first: Attempt, group: Attempt[]): ModelAggregate {
  const attempts = group.length;
  const succeeded = group.filter(attempt => attempt.status === 'succeeded');
  const failed = group.filter(attempt => attempt.status === 'failed').length;
  const timedOut = group.filter(attempt => attempt.status === 'timed_out').length;
  const rateLimited = group.filter(attempt => attempt.errorCategory === 'rate_limit').length;
  const costsOfSuccess = succeeded.map(attempt => attempt.metrics.costUsd).filter(isNumber);

  return {
    modelId: first.modelId,
    modelLabel: first.modelLabel,
    providerName: first.providerName,
    attempts,
    succeeded: succeeded.length,
    failed,
    timedOut,
    rateLimited,
    successRate: ratio(succeeded.length, attempts),
    errorRate: ratio(failed + timedOut, attempts),
    timeoutRate: ratio(timedOut, attempts),
    rateLimitRate: ratio(rateLimited, attempts),
    ttft: latencySummary(group, metrics => metrics.ttftMs),
    totalTime: latencySummary(group, metrics => metrics.totalMs),
    tokensPerSecond: latencySummary(group, metrics => metrics.genTokensPerSecond),
    inputTokens: totalSummary(group, metrics => metrics.inputTokens),
    outputTokens: totalSummary(group, metrics => metrics.outputTokens),
    knownCost: totalSummary(group, metrics => metrics.costUsd),
    meanCostPerSuccess: { value: mean(costsOfSuccess), sampleCount: costsOfSuccess.length },
  };
}

function ratio(count: number, total: number): number | null {
  return total > 0 ? count / total : null;
}

function measuredValues(attempts: Attempt[], pick: MetricPicker): number[] {
  return attempts.map(attempt => pick(attempt.metrics)).filter(isNumber);
}

/** A successful attempt without a value is missing data; failed attempts before a token are expected to lack it. */
function missingCount(attempts: Attempt[], pick: MetricPicker): number {
  return attempts.filter(attempt => attempt.status === 'succeeded' && pick(attempt.metrics) === null).length;
}

function latencySummary(attempts: Attempt[], pick: MetricPicker): LatencySummary {
  const values = measuredValues(attempts, pick);
  return {
    mean: mean(values),
    p50: percentile(values, 50),
    p95: percentile(values, 95),
    sampleCount: values.length,
    missingCount: missingCount(attempts, pick),
  };
}

function totalSummary(attempts: Attempt[], pick: MetricPicker): TotalSummary {
  const values = measuredValues(attempts, pick);
  return {
    total: values.length > 0 ? sum(values) : null,
    sampleCount: values.length,
    missingCount: missingCount(attempts, pick),
  };
}
