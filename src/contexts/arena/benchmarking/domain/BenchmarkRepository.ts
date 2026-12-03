import type { Benchmark } from './Benchmark';
import type { BenchmarkResult } from './BenchmarkResult';
import type { BenchmarkId } from './BenchmarkId';

export interface BenchmarkRepository {
  create(benchmark: Benchmark): Promise<void>;
  find(id: BenchmarkId): Promise<Benchmark | null>;
  saveResultCheckpoint(result: BenchmarkResult): Promise<void>;
  saveTerminalResult(result: BenchmarkResult, benchmark: Benchmark): Promise<void>;
}
