import type { Benchmark } from '../../domain/Benchmark';
import type { BenchmarkId } from '../../domain/BenchmarkId';
import type { BenchmarkRepository } from '../../domain/BenchmarkRepository';
import type { BenchmarkResult } from '../../domain/BenchmarkResult';

export interface SavedTerminalResult {
  result: BenchmarkResult;
  benchmark: Benchmark;
}

export class BenchmarkRepositoryMock implements BenchmarkRepository {
  readonly created: Benchmark[] = [];
  readonly checkpoints: BenchmarkResult[] = [];
  readonly terminalResults: SavedTerminalResult[] = [];
  private readonly byId = new Map<string, Benchmark>();

  willFind(id: string, benchmark: Benchmark | null): this {
    if (benchmark !== null) {
      this.byId.set(id, benchmark);
    } else {
      this.byId.delete(id);
    }
    return this;
  }

  async create(benchmark: Benchmark): Promise<void> {
    this.created.push(benchmark);
  }

  async find(id: BenchmarkId): Promise<Benchmark | null> {
    return this.byId.get(id.value) ?? null;
  }

  async saveResultCheckpoint(result: BenchmarkResult): Promise<void> {
    this.checkpoints.push(result);
  }

  async saveTerminalResult(result: BenchmarkResult, benchmark: Benchmark): Promise<void> {
    this.terminalResults.push({ result, benchmark });
  }
}
