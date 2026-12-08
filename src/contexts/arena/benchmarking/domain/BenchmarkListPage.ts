import type { BenchmarkSummaryPrimitives } from './BenchmarkSummary';

export interface BenchmarkListPage {
  items: BenchmarkSummaryPrimitives[];
  totalItems: number;
}
