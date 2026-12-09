import { describe, expect, it } from 'vitest';
import { TerminalBenchmarkSamplesFinder } from '../../../../../../src/contexts/arena/benchmarking/application/find/TerminalBenchmarkSamplesFinder';
import { TerminalBenchmarkSampleQueryMock } from '../../../../../../src/contexts/arena/benchmarking/application/__mocks__/TerminalBenchmarkSampleQueryMock';
import { TerminalBenchmarkSample } from '../../../../../../src/contexts/arena/benchmarking/domain/TerminalBenchmarkSample';
import type { TerminalBenchmarkSamplePrimitives } from '../../../../../../src/contexts/arena/benchmarking/domain/TerminalBenchmarkSample';

function primitives(overrides: Partial<TerminalBenchmarkSamplePrimitives> = {}): TerminalBenchmarkSamplePrimitives {
  return {
    resultId: overrides.resultId ?? crypto.randomUUID(),
    benchmarkId: overrides.benchmarkId ?? crypto.randomUUID(),
    benchmarkStartedAt: overrides.benchmarkStartedAt ?? '2026-12-09T10:00:00.000Z',
    modelId: 'modelId' in overrides ? (overrides.modelId as string | null) : crypto.randomUUID(),
    providerId: 'providerId' in overrides ? (overrides.providerId as string | null) : crypto.randomUUID(),
    providerNameSnapshot: overrides.providerNameSnapshot ?? 'Provider One',
    modelDisplayNameSnapshot: overrides.modelDisplayNameSnapshot ?? 'Alpha Model',
    status: overrides.status ?? 'succeeded',
    errorCategory: overrides.errorCategory ?? null,
    ttftMs: overrides.ttftMs ?? 120,
    totalMs: overrides.totalMs ?? 2000,
    generationTps: overrides.generationTps ?? '25',
    inputTokens: overrides.inputTokens ?? 10,
    outputTokens: overrides.outputTokens ?? 50,
    estimatedCostUsd: overrides.estimatedCostUsd ?? '0.0000795',
    costState: overrides.costState ?? 'calculated',
    revision: overrides.revision ?? 3,
  };
}

describe('TerminalBenchmarkSamplesFinder', () => {
  it('returns every terminal sample delivered by the query port', async () => {
    const samples = [
      TerminalBenchmarkSample.fromPrimitives(primitives({ resultId: 'result-1' })),
      TerminalBenchmarkSample.fromPrimitives(primitives({ resultId: 'result-2', status: 'timed_out' })),
    ];
    const query = new TerminalBenchmarkSampleQueryMock().willFind(samples);
    const finder = new TerminalBenchmarkSamplesFinder(query);

    const found = await finder.execute();

    expect(found).toHaveLength(2);
    expect(found.map((sample) => sample.toPrimitives().resultId)).toEqual(['result-1', 'result-2']);
  });

  it('returns an empty list when the history has no terminal results', async () => {
    const query = new TerminalBenchmarkSampleQueryMock().willFind([]);
    const finder = new TerminalBenchmarkSamplesFinder(query);

    expect(await finder.execute()).toEqual([]);
  });

  it('carries only the projection field list and never response text, credentials or raw payloads', async () => {
    const query = new TerminalBenchmarkSampleQueryMock().willFind([
      TerminalBenchmarkSample.fromPrimitives(primitives({ resultId: 'result-1' })),
    ]);
    const finder = new TerminalBenchmarkSamplesFinder(query);

    const found = (await finder.execute())[0]?.toPrimitives();
    expect(Object.keys(found ?? {}).sort()).toEqual([
      'benchmarkId',
      'benchmarkStartedAt',
      'costState',
      'errorCategory',
      'estimatedCostUsd',
      'generationTps',
      'inputTokens',
      'modelDisplayNameSnapshot',
      'modelId',
      'outputTokens',
      'providerId',
      'providerNameSnapshot',
      'resultId',
      'revision',
      'status',
      'totalMs',
      'ttftMs',
    ]);
    expect(found).not.toHaveProperty('responseText');
    expect(found).not.toHaveProperty('errorMessage');
    expect(found).not.toHaveProperty('providerRequestId');
  });

  it('allows a null model and provider reference for results without a model', async () => {
    const query = new TerminalBenchmarkSampleQueryMock().willFind([
      TerminalBenchmarkSample.fromPrimitives({ ...primitives(), modelId: null, providerId: null }),
    ]);
    const finder = new TerminalBenchmarkSamplesFinder(query);

    const found = (await finder.execute())[0]?.toPrimitives();
    expect(found?.modelId).toBeNull();
    expect(found?.providerId).toBeNull();
  });
});
