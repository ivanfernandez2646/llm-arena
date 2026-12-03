import type { BenchmarkPrimitives } from '../../../../../src/contexts/arena/benchmarking/domain/Benchmark';
import { Benchmark } from '../../../../../src/contexts/arena/benchmarking/domain/Benchmark';
import { CommonSettings } from '../../../../../src/contexts/arena/benchmarking/domain/CommonSettings';
import { BenchmarkResultMother } from './BenchmarkResult.mother';
import { MotherCreator } from '../../../../support/MotherCreator';

export class BenchmarkMother {
  static random(overrides: Partial<BenchmarkPrimitives> = {}): BenchmarkPrimitives {
    const id = MotherCreator.uuid();
    const startedAt = MotherCreator.isoInstant();
    const results = [BenchmarkResultMother.random({ benchmarkId: id })];
    return {
      id,
      prompt: `Tell me about ${MotherCreator.word()}`,
      commonSettings: CommonSettings.default().primitives,
      status: 'running',
      startedAt,
      finishedAt: null,
      revision: 0,
      createdAt: startedAt,
      results,
      ...overrides,
    };
  }

  static create(overrides: Partial<BenchmarkPrimitives> = {}): Benchmark {
    return Benchmark.fromPrimitives(BenchmarkMother.random(overrides));
  }
}
