import type { BenchmarkResultPrimitives } from '../../../../../src/contexts/arena/benchmarking/domain/BenchmarkResult';
import { BenchmarkResult } from '../../../../../src/contexts/arena/benchmarking/domain/BenchmarkResult';
import { MotherCreator } from '../../../../support/MotherCreator';

export class BenchmarkResultMother {
  static random(overrides: Partial<BenchmarkResultPrimitives> = {}): BenchmarkResultPrimitives {
    const createdAt = MotherCreator.isoInstant();
    return {
      id: MotherCreator.uuid(),
      benchmarkId: MotherCreator.uuid(),
      modelId: MotherCreator.uuid(),
      providerNameSnapshot: MotherCreator.word(),
      providerProtocolSnapshot: 'openai_chat_completions',
      modelDisplayNameSnapshot: `${MotherCreator.word()} ${MotherCreator.number({ min: 0, max: 9 })}`,
      externalModelIdSnapshot: `${MotherCreator.word()}-latest`,
      priceIdSnapshot: null,
      inputRateSnapshot: null,
      outputRateSnapshot: null,
      status: 'pending',
      responseText: null,
      errorCategory: null,
      errorMessage: null,
      providerHttpStatus: null,
      providerRequestId: null,
      ttftMs: null,
      totalMs: null,
      generationTps: null,
      inputTokens: null,
      outputTokens: null,
      usageSource: 'none',
      estimatedCostUsd: null,
      costState: 'unavailable',
      costUnavailableReason: null,
      providerCost: null,
      providerCostUnit: null,
      startedAt: null,
      finishedAt: null,
      revision: 0,
      createdAt,
      updatedAt: createdAt,
      ...overrides,
    };
  }

  static create(overrides: Partial<BenchmarkResultPrimitives> = {}): BenchmarkResult {
    return BenchmarkResult.fromPrimitives(BenchmarkResultMother.random(overrides));
  }
}
