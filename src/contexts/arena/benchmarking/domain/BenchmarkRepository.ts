import type { Benchmark } from './Benchmark';
import type { BenchmarkResult } from './BenchmarkResult';
import type { BenchmarkId } from './BenchmarkId';
import type { BenchmarkListCriteria } from './BenchmarkListCriteria';
import type { BenchmarkListPage } from './BenchmarkListPage';

export interface BenchmarkRepository {
  create(benchmark: Benchmark): Promise<void>;
  find(id: BenchmarkId): Promise<Benchmark | null>;
  list(criteria: BenchmarkListCriteria): Promise<BenchmarkListPage>;
  saveResultCheckpoint(result: BenchmarkResult): Promise<void>;
  saveTerminalResult(result: BenchmarkResult, benchmark: Benchmark): Promise<void>;
}
