import { describe, expect, it } from 'vitest';
import { ResultCompleter, type CompleteResultRequest } from '../../../../../src/contexts/arena/benchmarking/application/complete/ResultCompleter';
import { CostEstimator } from '../../../../../src/contexts/arena/pricing/application/calculate/CostEstimator';
import { BenchmarkRepositoryMock } from '../../../../../src/contexts/arena/benchmarking/application/__mocks__/BenchmarkRepositoryMock';
import { ClockMock } from '../../../../../src/contexts/arena/shared/domain/__mocks__/ClockMock';
import type { EventBus } from '../../../../../src/contexts/arena/shared/domain/eventBus/EventBus';
import type { DomainEvent } from '../../../../../src/contexts/arena/shared/domain/eventBus/DomainEvent';
import { ErrorCategory } from '../../../../../src/contexts/arena/benchmarking/domain/ErrorCategory';
import { GenerationThroughput } from '../../../../../src/contexts/arena/benchmarking/domain/GenerationThroughput';
import { ProviderReportedCost } from '../../../../../src/contexts/arena/benchmarking/domain/ProviderReportedCost';
import { TokenUsage } from '../../../../../src/contexts/arena/benchmarking/domain/TokenUsage';
import { BenchmarkNotFound } from '../../../../../src/contexts/arena/benchmarking/domain/BenchmarkNotFound';
import { ResultNotInBenchmark } from '../../../../../src/contexts/arena/benchmarking/domain/ResultNotInBenchmark';
import { BenchmarkMother } from '../domain/Benchmark.mother';
import { BenchmarkResultMother } from '../domain/BenchmarkResult.mother';
import type { Benchmark } from '../../../../../src/contexts/arena/benchmarking/domain/Benchmark';

const ISO_NOW = '2026-12-03T10:05:00.000Z';
const BENCHMARK_ID = '11111111-1111-4111-8111-111111111111';
const RESULT_ID = '22222222-2222-4222-8222-222222222222';
const OTHER_RESULT_ID = '33333333-3333-4333-8333-333333333333';
const PROVIDER_ID = '44444444-4444-4444-8444-444444444444';

class RecordingEventBus implements EventBus {
  readonly published: DomainEvent[] = [];

  async publish(events: DomainEvent[]): Promise<void> {
    this.published.push(...events);
  }
}

interface Fixture {
  repository: BenchmarkRepositoryMock;
  eventBus: RecordingEventBus;
  completer: ResultCompleter;
}

function createFixture(benchmark: Benchmark): Fixture {
  const repository = new BenchmarkRepositoryMock();
  repository.willFind(BENCHMARK_ID, benchmark);
  const eventBus = new RecordingEventBus();
  const completer = new ResultCompleter({
    repository,
    costEstimator: new CostEstimator(),
    eventBus,
    clock: new ClockMock(ISO_NOW),
  });
  return { repository, eventBus, completer };
}

function benchmarkWithResult(resultOverrides: Partial<Parameters<typeof BenchmarkResultMother.random>[0]> = {}): Benchmark {
  return BenchmarkMother.create({
    id: BENCHMARK_ID,
    results: [
      BenchmarkResultMother.random({
        benchmarkId: BENCHMARK_ID,
        id: RESULT_ID,
        status: 'running',
        ...resultOverrides,
      }),
    ],
  });
}

function benchmarkWithTwoResults(): Benchmark {
  return BenchmarkMother.create({
    id: BENCHMARK_ID,
    results: [
      BenchmarkResultMother.random({
        benchmarkId: BENCHMARK_ID,
        id: RESULT_ID,
        status: 'running',
      }),
      BenchmarkResultMother.random({
        benchmarkId: BENCHMARK_ID,
        id: OTHER_RESULT_ID,
        status: 'running',
      }),
    ],
  });
}

function successRequest(overrides: Partial<Extract<CompleteResultRequest['outcome'], { kind: 'succeeded' }>> = {}): CompleteResultRequest {
  return {
    benchmarkId: BENCHMARK_ID,
    resultId: RESULT_ID,
    providerId: PROVIDER_ID,
    outcome: {
      kind: 'succeeded',
      responseText: 'Hello world',
      ttftMs: 250,
      totalMs: 1200,
      throughput: GenerationThroughput.fromValue('55.5'),
      usage: TokenUsage.reported(4, 50),
      providerCost: null,
      finishedAt: ISO_NOW,
      ...overrides,
    },
  };
}

describe('ResultCompleter', () => {
  it('applies the terminal success, recomputes the benchmark status and publishes exactly one completion event', async () => {
    const fixture = createFixture(benchmarkWithResult());
    await fixture.completer.execute(successRequest());

    expect(fixture.repository.terminalResults).toHaveLength(1);
    const saved = fixture.repository.terminalResults[0];
    expect(saved?.result.statusValue).toBe('succeeded');
    expect(saved?.result.responseTextValue).toBe('Hello world');
    expect(saved?.result.revision).toBe(1);
    expect(saved?.benchmark.statusValue).toBe('succeeded');
    expect(saved?.benchmark.revision).toBe(1);

    expect(fixture.eventBus.published).toHaveLength(2);
    expect(fixture.eventBus.published[0]?.eventName).toBe('benchmarking.benchmark-result.completed');
    expect(fixture.eventBus.published[0]?.payload).toMatchObject({
      resultId: RESULT_ID,
      benchmarkId: BENCHMARK_ID,
      modelId: saved?.result.modelId,
      providerId: PROVIDER_ID,
      status: 'succeeded',
      ttftMs: 250,
      totalMs: 1200,
      generationTps: '55.5',
      inputTokens: 4,
      outputTokens: 50,
      estimatedCost: { amount: null, state: 'unavailable', reason: 'missing_price' },
      revision: 1,
    });
    expect(fixture.eventBus.published[1]?.eventName).toBe('benchmarking.benchmark.completed');
    expect(fixture.eventBus.published[1]?.payload).toMatchObject({
      benchmarkId: BENCHMARK_ID,
      status: 'succeeded',
      finishedAt: ISO_NOW,
      revision: 1,
    });
  });

  it('calculates the estimated cost from the immutable price snapshot', async () => {
    const fixture = createFixture(
      benchmarkWithResult({
        inputRateSnapshot: '2',
        outputRateSnapshot: '4',
        usageSource: 'provider_reported',
        inputTokens: 1000,
        outputTokens: 2000,
      }),
    );
    await fixture.completer.execute(
      successRequest({ usage: TokenUsage.reported(1000, 2000) }),
    );
    const saved = fixture.repository.terminalResults[0];
    expect(saved?.result.toPrimitives().estimatedCostUsd).toBe('0.01');
    expect(fixture.eventBus.published[0]?.payload).toMatchObject({
      estimatedCost: { amount: '0.01', state: 'calculated' },
    });
  });

  it('marks unavailable costs with their precise reason', async () => {
    const missingPrice = createFixture(benchmarkWithResult({ usageSource: 'provider_reported', inputTokens: 1, outputTokens: 1 }));
    await missingPrice.completer.execute(successRequest({ usage: TokenUsage.reported(1, 1) }));
    expect(missingPrice.repository.terminalResults[0]?.result.toPrimitives().costUnavailableReason).toBe('missing_price');

    const missingUsage = createFixture(
      benchmarkWithResult({ inputRateSnapshot: '2', outputRateSnapshot: '4', usageSource: 'provider_reported' }),
    );
    await missingUsage.completer.execute(
      successRequest({ usage: TokenUsage.reported(null, null) }),
    );
    expect(missingUsage.repository.terminalResults[0]?.result.toPrimitives().costUnavailableReason).toBe('no_usage');
  });

  it('keeps provider-reported cost with its unit, separate from the estimate', async () => {
    const fixture = createFixture(benchmarkWithResult());
    await fixture.completer.execute(
      successRequest({ providerCost: ProviderReportedCost.fromValue('0.25', 'credits') }),
    );
    const saved = fixture.repository.terminalResults[0];
    expect(saved?.result.toPrimitives().providerCost).toBe('0.25');
    expect(saved?.result.toPrimitives().providerCostUnit).toBe('credits');
    expect(fixture.eventBus.published[0]?.payload).toMatchObject({ status: 'succeeded' });
  });

  it('applies a categorized failure and fails the benchmark', async () => {
    const fixture = createFixture(benchmarkWithResult());
    await fixture.completer.execute({
      benchmarkId: BENCHMARK_ID,
      resultId: RESULT_ID,
      providerId: PROVIDER_ID,
      outcome: {
        kind: 'failed',
        category: ErrorCategory.authentication(),
        message: 'The provider rejected the credential (HTTP 401)',
        httpStatus: 401,
        requestId: 'req_1',
        responseText: null,
        ttftMs: null,
        totalMs: 40,
        usage: TokenUsage.reported(null, null),
        providerCost: null,
        finishedAt: ISO_NOW,
      },
    });

    const saved = fixture.repository.terminalResults[0];
    expect(saved?.result.statusValue).toBe('failed');
    expect(saved?.result.toPrimitives().errorCategory).toBe('authentication');
    expect(saved?.result.toPrimitives().providerHttpStatus).toBe(401);
    expect(saved?.benchmark.statusValue).toBe('failed');
    expect(fixture.eventBus.published[0]?.payload).toMatchObject({ status: 'failed', errorCategory: 'authentication' });
  });

  it('applies a timeout and keeps partial text and TTFT', async () => {
    const fixture = createFixture(benchmarkWithResult({ status: 'streaming', responseText: 'partial' }));
    await fixture.completer.execute({
      benchmarkId: BENCHMARK_ID,
      resultId: RESULT_ID,
      providerId: PROVIDER_ID,
      outcome: {
        kind: 'timedOut',
        responseText: 'partial',
        ttftMs: 120,
        totalMs: 120000,
        usage: TokenUsage.reported(null, null),
        providerCost: null,
        finishedAt: ISO_NOW,
      },
    });
    const saved = fixture.repository.terminalResults[0];
    expect(saved?.result.statusValue).toBe('timed_out');
    expect(saved?.result.responseTextValue).toBe('partial');
    expect(saved?.result.toPrimitives().ttftMs).toBe(120);
    expect(saved?.benchmark.statusValue).toBe('failed');
  });

  it('keeps the aggregate running with no revision bump while another result is still non-terminal', async () => {
    const benchmark = benchmarkWithTwoResults();
    const fixture = createFixture(benchmark);
    await fixture.completer.execute(successRequest());

    const saved = fixture.repository.terminalResults[0];
    expect(saved?.benchmark.statusValue).toBe('running');
    expect(saved?.benchmark.toPrimitives().revision).toBe(0);
    expect(saved?.result.statusValue).toBe('succeeded');

    const stillRunning = fixture.repository.terminalResults.filter(
      (entry) => entry.benchmark.statusValue !== 'running',
    );
    expect(stillRunning).toHaveLength(0);
    expect(fixture.eventBus.published).toHaveLength(2);
    expect(fixture.eventBus.published[1]?.eventName).toBe('benchmarking.benchmark.updated');
    expect(fixture.eventBus.published[1]?.payload).toMatchObject({
      benchmarkId: BENCHMARK_ID,
      status: 'running',
      revision: 0,
    });
  });

  it('finalizes the aggregate only when the last result reaches a terminal state', async () => {
    const benchmark = benchmarkWithTwoResults();
    const fixture = createFixture(benchmark);
    await fixture.completer.execute(successRequest());
    await fixture.completer.execute({
      benchmarkId: BENCHMARK_ID,
      resultId: OTHER_RESULT_ID,
      providerId: PROVIDER_ID,
      outcome: {
        kind: 'failed',
        category: ErrorCategory.network(),
        message: 'Connection reset',
        httpStatus: null,
        requestId: null,
        responseText: null,
        ttftMs: null,
        totalMs: 10,
        usage: TokenUsage.reported(null, null),
        providerCost: null,
        finishedAt: ISO_NOW,
      },
    });

    expect(fixture.repository.terminalResults).toHaveLength(2);
    const finished = fixture.repository.terminalResults[1];
    expect(finished?.benchmark.statusValue).toBe('partial_failure');
    expect(finished?.benchmark.toPrimitives().revision).toBe(1);
    expect(finished?.benchmark.toPrimitives().finishedAt).toBe(ISO_NOW);
    expect(fixture.eventBus.published[3]?.eventName).toBe('benchmarking.benchmark.completed');
    expect(fixture.eventBus.published[3]?.payload).toMatchObject({ status: 'partial_failure', revision: 1 });
  });

  it('is a no-op for an already terminal result: no save, no revision, no event', async () => {
    const fixture = createFixture(benchmarkWithResult({ status: 'failed' }));
    await fixture.completer.execute(successRequest());
    expect(fixture.repository.terminalResults).toHaveLength(0);
    expect(fixture.eventBus.published).toHaveLength(0);
  });

  it('rejects an unknown benchmark and a result outside it', async () => {
    const missing = createFixture(benchmarkWithResult());
    missing.repository.willFind(BENCHMARK_ID, null);
    await expect(missing.completer.execute(successRequest())).rejects.toBeInstanceOf(BenchmarkNotFound);

    const foreign = createFixture(benchmarkWithResult());
    await expect(
      foreign.completer.execute({ ...successRequest(), resultId: '99999999-9999-4999-8999-999999999999' }),
    ).rejects.toBeInstanceOf(ResultNotInBenchmark);
  });
});
