export type TerminalBenchmarkSampleStatus = 'succeeded' | 'failed' | 'timed_out' | 'interrupted';

export interface TerminalBenchmarkSamplePrimitives {
  resultId: string;
  benchmarkId: string;
  benchmarkStartedAt: string;
  modelId: string | null;
  providerId: string | null;
  providerNameSnapshot: string;
  modelDisplayNameSnapshot: string;
  status: TerminalBenchmarkSampleStatus;
  errorCategory: string | null;
  ttftMs: number | null;
  totalMs: number | null;
  generationTps: string | null;
  inputTokens: number | null;
  outputTokens: number | null;
  estimatedCostUsd: string | null;
  costState: 'calculated' | 'unavailable';
  revision: number;
}

export class TerminalBenchmarkSample {
  private constructor(private readonly primitives: TerminalBenchmarkSamplePrimitives) {}

  static fromPrimitives(primitives: TerminalBenchmarkSamplePrimitives): TerminalBenchmarkSample {
    return new TerminalBenchmarkSample({ ...primitives });
  }

  toPrimitives(): TerminalBenchmarkSamplePrimitives {
    return { ...this.primitives };
  }
}
