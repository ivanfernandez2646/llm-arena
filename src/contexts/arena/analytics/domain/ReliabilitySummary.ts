import type { AnalyticsSample, AnalyticsSampleStatus } from './AnalyticsSample';

export const ANALYTICS_ERROR_CATEGORIES = [
  'configuration',
  'authentication',
  'rate_limit',
  'timeout',
  'network',
  'provider',
  'invalid_response',
  'interrupted',
  'unknown',
] as const;

export type AnalyticsErrorCategory = (typeof ANALYTICS_ERROR_CATEGORIES)[number];

export type ReliabilityErrorCategoryCounts = Record<AnalyticsErrorCategory, number>;

export interface ReliabilitySummaryPrimitives {
  attempts: number;
  successes: number;
  failures: number;
  successRate: number | null;
  errorRate: number | null;
  timeoutRate: number | null;
  timeoutCount: number;
  rateLimitCount: number;
  interruptedCount: number;
  errorCategoryCounts: ReliabilityErrorCategoryCounts;
}

export class ReliabilitySummary {
  private constructor(private readonly primitives: ReliabilitySummaryPrimitives) {}

  static calculate(samples: AnalyticsSample[]): ReliabilitySummary {
    const attempts = samples.length;
    const successes = samples.filter((sample) => sample.status === 'succeeded').length;
    const timeouts = countStatus(samples, 'timed_out');
    const interruptions = countStatus(samples, 'interrupted');
    const categoryCounts = emptyErrorCategoryCounts();
    for (const sample of samples) {
      if (sample.errorCategory !== null && sample.errorCategory in categoryCounts) {
        categoryCounts[sample.errorCategory as AnalyticsErrorCategory] += 1;
      }
    }
    const failures = attempts - successes;
    return new ReliabilitySummary({
      attempts,
      successes,
      failures,
      successRate: rate(successes, attempts),
      errorRate: rate(failures, attempts),
      timeoutRate: rate(timeouts, attempts),
      timeoutCount: timeouts,
      rateLimitCount: categoryCounts.rate_limit,
      interruptedCount: interruptions,
      errorCategoryCounts: categoryCounts,
    });
  }

  toPrimitives(): ReliabilitySummaryPrimitives {
    return {
      ...this.primitives,
      errorCategoryCounts: { ...this.primitives.errorCategoryCounts },
    };
  }
}

function countStatus(samples: AnalyticsSample[], status: AnalyticsSampleStatus): number {
  return samples.filter((sample) => sample.status === status).length;
}

function rate(numerator: number, attempts: number): number | null {
  return attempts === 0 ? null : numerator / attempts;
}

function emptyErrorCategoryCounts(): ReliabilityErrorCategoryCounts {
  return Object.fromEntries(ANALYTICS_ERROR_CATEGORIES.map((category) => [category, 0])) as ReliabilityErrorCategoryCounts;
}
