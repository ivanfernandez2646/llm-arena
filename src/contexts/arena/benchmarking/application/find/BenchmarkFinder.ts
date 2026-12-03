import type { BenchmarkRepository } from '../../domain/BenchmarkRepository';
import type { BenchmarkPrimitives } from '../../domain/Benchmark';
import { BenchmarkId } from '../../domain/BenchmarkId';
import { BenchmarkNotFound } from '../../domain/BenchmarkNotFound';

export class BenchmarkFinder {
  constructor(private readonly repository: BenchmarkRepository) {}

  async execute(id: string): Promise<BenchmarkPrimitives> {
    const benchmark = await this.repository.find(BenchmarkId.fromValue(id));
    if (benchmark === null) {
      throw new BenchmarkNotFound(id);
    }
    return benchmark.toPrimitives();
  }
}
