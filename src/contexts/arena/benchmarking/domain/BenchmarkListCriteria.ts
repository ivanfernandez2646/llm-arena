import type { BenchmarkStatusValue } from './BenchmarkStatus';

export interface BenchmarkListCriteria {
  page: number;
  pageSize: number;
  status: BenchmarkStatusValue | null;
}
