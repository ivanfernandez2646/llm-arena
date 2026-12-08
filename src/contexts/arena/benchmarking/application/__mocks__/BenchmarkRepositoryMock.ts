import type { Benchmark } from '../../domain/Benchmark';
import type { BenchmarkId } from '../../domain/BenchmarkId';
import type { BenchmarkRepository } from '../../domain/BenchmarkRepository';
import type { BenchmarkResult } from '../../domain/BenchmarkResult';
import type { BenchmarkListCriteria } from '../../domain/BenchmarkListCriteria';
import type { BenchmarkListPage } from '../../domain/BenchmarkListPage';
import type { BenchmarkResultId } from '../../domain/BenchmarkResultId';

export interface SavedTerminalResult {
  result: BenchmarkResult;
  benchmark: Benchmark;
}

export class BenchmarkRepositoryMock implements BenchmarkRepository {
  readonly created: Benchmark[] = [];
  readonly checkpoints: BenchmarkResult[] = [];
  readonly terminalResults: SavedTerminalResult[] = [];
  readonly listCalls: BenchmarkListCriteria[] = [];
  private readonly byId = new Map<string, Benchmark>();
  private listPage: BenchmarkListPage = { items: [], totalItems: 0 };
  nonTerminalResultIds: BenchmarkResultId[] = [];
  reconcileCalls = 0;

  willFind(id: string, benchmark: Benchmark | null): this {
    if (benchmark !== null) {
      this.byId.set(id, benchmark);
    } else {
      this.byId.delete(id);
    }
    return this;
  }

  willList(page: BenchmarkListPage): this {
    this.listPage = page;
    return this;
  }

  async create(benchmark: Benchmark): Promise<void> {
    this.created.push(benchmark);
  }

  async find(id: BenchmarkId): Promise<Benchmark | null> {
    return this.byId.get(id.value) ?? null;
  }

  async list(criteria: BenchmarkListCriteria): Promise<BenchmarkListPage> {
    this.listCalls.push(criteria);
    return this.listPage;
  }

  async findNonTerminalResultIds(): Promise<BenchmarkResultId[]> {
    return this.nonTerminalResultIds;
  }

  async reconcileInterrupted(): Promise<void> {
    this.reconcileCalls += 1;
  }

  async saveResultCheckpoint(result: BenchmarkResult): Promise<void> {
    this.checkpoints.push(result);
  }

  async saveTerminalResult(result: BenchmarkResult, benchmark: Benchmark): Promise<void> {
    this.terminalResults.push({ result, benchmark });
  }
}
