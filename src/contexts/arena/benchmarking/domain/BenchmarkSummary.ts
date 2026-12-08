import type { BenchmarkStatusValue } from './BenchmarkStatus';

export interface BenchmarkSummaryPrimitives {
  id: string;
  prompt: string;
  status: BenchmarkStatusValue;
  startedAt: string;
  modelCount: number;
}
