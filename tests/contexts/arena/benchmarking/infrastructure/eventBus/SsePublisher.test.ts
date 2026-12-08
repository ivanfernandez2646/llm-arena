import { describe, expect, it } from 'vitest';
import { SsePublisher } from '../../../../../../src/contexts/arena/benchmarking/infrastructure/eventBus/SsePublisher';
import type { SseHub } from '../../../../../../src/contexts/arena/benchmarking/infrastructure/eventBus/SseHub';
import { BenchmarkUpdatedDomainEvent } from '../../../../../../src/contexts/arena/benchmarking/domain/BenchmarkUpdatedDomainEvent';
import { BenchmarkCompletedDomainEvent } from '../../../../../../src/contexts/arena/benchmarking/domain/BenchmarkCompletedDomainEvent';
import { BenchmarkResultCompletedDomainEvent } from '../../../../../../src/contexts/arena/benchmarking/domain/BenchmarkResultCompletedDomainEvent';
import { BenchmarkResultUpdatedDomainEvent } from '../../../../../../src/contexts/arena/benchmarking/domain/BenchmarkResultUpdatedDomainEvent';
import { BenchmarkStartedDomainEvent } from '../../../../../../src/contexts/arena/benchmarking/domain/BenchmarkStartedDomainEvent';

const BENCHMARK_ID = '11111111-1111-4111-8111-111111111111';
const RESULT_ID = '22222222-2222-4222-8222-222222222222';
const OCCURRED_ON = '2026-12-08T10:00:00.000Z';

class RecordingHub {
  readonly broadcasts: { benchmarkId: string; frame: string }[] = [];
  readonly closedBenchmarks: string[] = [];

  broadcast(benchmarkId: string, frame: string): void {
    this.broadcasts.push({ benchmarkId, frame });
  }

  closeBenchmark(benchmarkId: string): void {
    this.closedBenchmarks.push(benchmarkId);
  }
}

describe('SsePublisher', () => {
  it('broadcasts one wire frame per benchmarking event and never closes on non-completion events', () => {
    const hub = new RecordingHub();
    const publisher = new SsePublisher({ hub: hub as unknown as SseHub });

    publisher.on(
      BenchmarkResultUpdatedDomainEvent.create(
        {
          benchmarkId: BENCHMARK_ID,
          resultId: RESULT_ID,
          status: 'running',
          responseText: null,
          error: null,
          ttftMs: null,
          totalMs: null,
          generationTps: null,
          inputTokens: null,
          outputTokens: null,
          usageSource: 'none',
          estimatedCost: { amount: null, state: 'unavailable', reason: null },
          revision: 1,
          benchmarkRevision: 0,
        },
        OCCURRED_ON,
      ),
    );
    publisher.on(
      BenchmarkResultCompletedDomainEvent.create(
        {
          resultId: RESULT_ID,
          benchmarkId: BENCHMARK_ID,
          benchmarkStartedAt: OCCURRED_ON,
          modelId: null,
          providerId: null,
          providerNameSnapshot: 'Host',
          modelDisplayNameSnapshot: 'Model',
          status: 'succeeded',
          responseText: 'Hello',
          errorCategory: null,
          errorMessage: null,
          providerHttpStatus: null,
          providerRequestId: null,
          ttftMs: 100,
          totalMs: 500,
          generationTps: '10',
          inputTokens: 1,
          outputTokens: 2,
          usageSource: 'provider_reported',
          estimatedCost: { amount: null, state: 'unavailable', reason: 'missing_price' },
          revision: 2,
        },
        OCCURRED_ON,
      ),
    );
    publisher.on(
      BenchmarkUpdatedDomainEvent.create(
        { benchmarkId: BENCHMARK_ID, status: 'running', finishedAt: null, revision: 0 },
        OCCURRED_ON,
      ),
    );

    expect(hub.broadcasts.map((broadcast) => broadcast.benchmarkId)).toEqual([
      BENCHMARK_ID,
      BENCHMARK_ID,
      BENCHMARK_ID,
    ]);
    expect(hub.broadcasts[0]?.frame.startsWith('event: result.updated\n')).toBe(true);
    expect(hub.broadcasts[1]?.frame.startsWith('event: result.updated\n')).toBe(true);
    expect(hub.broadcasts[2]?.frame.startsWith('event: benchmark.updated\n')).toBe(true);
    expect(hub.closedBenchmarks).toEqual([]);
  });

  it('closes the benchmark subscribers after the completion frame is delivered', () => {
    const hub = new RecordingHub();
    const publisher = new SsePublisher({ hub: hub as unknown as SseHub });

    publisher.on(
      BenchmarkCompletedDomainEvent.create(
        { benchmarkId: BENCHMARK_ID, status: 'succeeded', finishedAt: OCCURRED_ON, revision: 5 },
        OCCURRED_ON,
      ),
    );

    expect(hub.broadcasts).toHaveLength(1);
    expect(hub.broadcasts[0]?.frame.startsWith('event: benchmark.completed\n')).toBe(true);
    expect(hub.closedBenchmarks).toEqual([BENCHMARK_ID]);
  });

  it('ignores events outside the projection', () => {
    const hub = new RecordingHub();
    const publisher = new SsePublisher({ hub: hub as unknown as SseHub });

    publisher.on(
      BenchmarkStartedDomainEvent.create(
        { benchmarkId: BENCHMARK_ID, prompt: 'p', modelIds: ['m'], startedAt: OCCURRED_ON },
        OCCURRED_ON,
      ),
    );

    expect(hub.broadcasts).toHaveLength(0);
    expect(hub.closedBenchmarks).toHaveLength(0);
  });
});
