import type { Benchmark } from './Benchmark';
import type { BenchmarkResult } from './BenchmarkResult';
import type { BenchmarkId } from './BenchmarkId';
import type { BenchmarkResultId } from './BenchmarkResultId';
import type { BenchmarkListCriteria } from './BenchmarkListCriteria';
import type { BenchmarkListPage } from './BenchmarkListPage';

export interface BenchmarkRepository {
  create(benchmark: Benchmark): Promise<void>;
  find(id: BenchmarkId): Promise<Benchmark | null>;
  list(criteria: BenchmarkListCriteria): Promise<BenchmarkListPage>;
  findNonTerminalResultIds(): Promise<BenchmarkResultId[]>;
  reconcileInterrupted(resultIds: BenchmarkResultId[], recoveredAt: string): Promise<void>;
  saveResultCheckpoint(result: BenchmarkResult): Promise<void>;
  saveTerminalResult(result: BenchmarkResult, benchmark: Benchmark): Promise<void>;
}
