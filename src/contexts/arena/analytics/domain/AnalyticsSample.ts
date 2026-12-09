export const ANALYTICS_SAMPLE_STATUSES = ['succeeded', 'failed', 'timed_out', 'interrupted'] as const;
export type AnalyticsSampleStatus = (typeof ANALYTICS_SAMPLE_STATUSES)[number];

export interface AnalyticsSamplePrimitives {
  resultId: string;
  benchmarkId: string;
  benchmarkStartedAt: string;
  modelId: string | null;
  providerId: string | null;
  providerNameSnapshot: string;
  modelDisplayNameSnapshot: string;
  status: AnalyticsSampleStatus;
  errorCategory: string | null;
  ttftMs: number | null;
  totalMs: number | null;
  generationTps: string | null;
  inputTokens: number | null;
  outputTokens: number | null;
  estimatedCostUsd: string | null;
  costState: 'calculated' | 'unavailable';
  sourceRevision: number;
  projectedAt: string;
}

export class AnalyticsSample {
  private constructor(private readonly primitives: AnalyticsSamplePrimitives) {}

  static fromPrimitives(primitives: AnalyticsSamplePrimitives): AnalyticsSample {
    return new AnalyticsSample({ ...primitives });
  }

  get modelId(): string | null {
    return this.primitives.modelId;
  }

  get status(): AnalyticsSampleStatus {
    return this.primitives.status;
  }

  get errorCategory(): string | null {
    return this.primitives.errorCategory;
  }

  toPrimitives(): AnalyticsSamplePrimitives {
    return { ...this.primitives };
  }
}
