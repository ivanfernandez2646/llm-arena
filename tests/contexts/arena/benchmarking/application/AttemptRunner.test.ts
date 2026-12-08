import { describe, expect, it, vi } from 'vitest';
import { AttemptRunner, type AttemptDispatchCommand } from '../../../../../src/contexts/arena/benchmarking/application/run/AttemptRunner';
import { ResultCompleter, type CompleteResultRequest } from '../../../../../src/contexts/arena/benchmarking/application/complete/ResultCompleter';
import { CostEstimator } from '../../../../../src/contexts/arena/pricing/application/calculate/CostEstimator';
import { BenchmarkRepositoryMock } from '../../../../../src/contexts/arena/benchmarking/application/__mocks__/BenchmarkRepositoryMock';
import type { Clock } from '../../../../../src/contexts/arena/shared/domain/Clock';
import type { ChatCompletionsGateway, ChatCompletionsRequest, GatewayStreamFailure, GatewayStreamSuccess } from '../../../../../src/contexts/arena/benchmarking/domain/ChatCompletionsGateway';
import type { EventBus } from '../../../../../src/contexts/arena/shared/domain/eventBus/EventBus';
import type { DomainEvent } from '../../../../../src/contexts/arena/shared/domain/eventBus/DomainEvent';
import { BenchmarkMother } from '../domain/Benchmark.mother';
import { BenchmarkResultMother } from '../domain/BenchmarkResult.mother';
import type { Benchmark } from '../../../../../src/contexts/arena/benchmarking/domain/Benchmark';

const ISO_NOW = '2026-12-03T10:00:00.000Z';
const BENCHMARK_ID = '11111111-1111-4111-8111-111111111111';
const RESULT_ID = '22222222-2222-4222-8222-222222222222';
const MODEL_ID = '33333333-3333-4333-8333-333333333333';
const PROVIDER_ID = '44444444-4444-4444-8444-444444444444';

class MutableClock implements Clock {
  monotonic = 0;

  nowIso(): string {
    return ISO_NOW;
  }

  monotonicMs(): number {
    return this.monotonic;
  }
}

class RecordingEventBus implements EventBus {
  readonly published: DomainEvent[] = [];

  async publish(events: DomainEvent[]): Promise<void> {
    this.published.push(...events);
  }
}

function benchmarkWithResult(): Benchmark {
  return BenchmarkMother.create({
    id: BENCHMARK_ID,
    prompt: 'Explain streaming',
    results: [
      BenchmarkResultMother.random({
        benchmarkId: BENCHMARK_ID,
        id: RESULT_ID,
        modelId: MODEL_ID,
        status: 'pending',
      }),
    ],
  });
}

function streamingGateway(
  deltas: string[],
  result: GatewayStreamSuccess | GatewayStreamFailure,
): { gateway: ChatCompletionsGateway; requests: ChatCompletionsRequest[] } {
  const requests: ChatCompletionsRequest[] = [];
  const gateway: ChatCompletionsGateway = {
    async execute(request) {
      requests.push(request);
      for (const delta of deltas) {
        request.onProgress?.(delta);
      }
      return result;
    },
  };
  return { gateway, requests };
}

interface Fixture {
  clock: MutableClock;
  repository: BenchmarkRepositoryMock;
  eventBus: RecordingEventBus;
  completer: ResultCompleter;
  completerExecute: ReturnType<typeof vi.fn>;
}

function createFixture(): Fixture {
  const clock = new MutableClock();
  const repository = new BenchmarkRepositoryMock();
  repository.willFind(BENCHMARK_ID, benchmarkWithResult());
  const eventBus = new RecordingEventBus();
  const completer = new ResultCompleter({
    repository,
    costEstimator: new CostEstimator(),
    eventBus,
    clock,
  });
  const completerExecute = vi.spyOn(completer, 'execute');
  return { clock, repository, eventBus, completer, completerExecute };
}

const DISPATCH: AttemptDispatchCommand = {
  benchmarkId: BENCHMARK_ID,
  resultId: RESULT_ID,
  providerId: PROVIDER_ID,
  request: {
    baseUrl: 'https://provider.example/api/v1',
    apiKeyEnv: 'ARENA_TEST_KEY',
    model: 'vendor/model-name',
    sendSessionHeader: true,
    providerCostUnit: null,
  },
};

function createRunner(
  fixture: Fixture,
  gateway: ChatCompletionsGateway,
  onUnhandledFailure?: (context: { benchmarkId: string; resultId: string }, error: unknown) => void,
): AttemptRunner {
  return new AttemptRunner({
    gateway,
    repository: fixture.repository,
    clock: fixture.clock,
    eventBus: fixture.eventBus,
    resultCompleter: fixture.completer,
    onUnhandledFailure,
  });
}

function successResult(overrides: Partial<GatewayStreamSuccess> = {}): GatewayStreamSuccess {
  return {
    ok: true,
    text: 'Hello world',
    ttftMs: 250,
    totalMs: 1200,
    firstTextAtMs: 1250,
    endedAtMs: 2250,
    usage: { inputTokens: 4, outputTokens: 50 },
    providerCost: null,
    ...overrides,
  };
}

describe('AttemptRunner', () => {
  it('moves the result to running, persists the checkpoint and dispatches with the stored snapshot', async () => {
    const fixture = createFixture();
    const { gateway, requests } = streamingGateway([], successResult());
    const runner = createRunner(fixture, gateway);
    await runner.execute(DISPATCH);

    expect(fixture.repository.checkpoints.length).toBeGreaterThanOrEqual(1);
    expect(fixture.repository.checkpoints[0]?.statusValue).toBe('running');
    expect(fixture.repository.checkpoints[0]?.toPrimitives().startedAt).toBe(ISO_NOW);
    expect(requests[0]).toMatchObject({
      baseUrl: DISPATCH.request.baseUrl,
      apiKeyEnv: DISPATCH.request.apiKeyEnv,
      model: DISPATCH.request.model,
      sendSessionHeader: true,
      prompt: 'Explain streaming',
      benchmarkId: BENCHMARK_ID,
      timeoutMs: 120000,
      providerCostUnit: null,
    });
    expect(fixture.completerExecute).toHaveBeenCalledTimes(1);
  });

  it('completes the result as succeeded with metrics, usage and throughput from the stream', async () => {
    const fixture = createFixture();
    const { gateway } = streamingGateway([], successResult());
    const runner = createRunner(fixture, gateway);
    await runner.execute(DISPATCH);

    const request = fixture.completerExecute.mock.calls[0]?.[0] as CompleteResultRequest;
    expect(request.benchmarkId).toBe(BENCHMARK_ID);
    expect(request.resultId).toBe(RESULT_ID);
    expect(request.providerId).toBe(PROVIDER_ID);
    expect(request.outcome.kind).toBe('succeeded');
    expect(request.outcome).toMatchObject({
      responseText: 'Hello world',
      ttftMs: 250,
      totalMs: 1200,
    });
    const outcome = request.outcome as Extract<CompleteResultRequest['outcome'], { kind: 'succeeded' }>;
    expect(outcome.throughput?.tokensPerSecond).toBe('50');
    expect(outcome.usage.source).toBe('provider_reported');
    expect(outcome.usage.outputTokens).toBe(50);
  });

  it('yields no throughput without a generation interval', async () => {
    const fixture = createFixture();
    const { gateway } = streamingGateway(
      [],
      successResult({ firstTextAtMs: null, ttftMs: null, usage: { inputTokens: 4, outputTokens: 50 } }),
    );
    const runner = createRunner(fixture, gateway);
    await runner.execute(DISPATCH);

    const outcome = fixture.completerExecute.mock.calls[0]?.[0] as CompleteResultRequest;
    const succeeded = outcome.outcome as Extract<CompleteResultRequest['outcome'], { kind: 'succeeded' }>;
    expect(succeeded.throughput).toBeNull();
  });

  it('completes the result as failed with the sanitized provider error', async () => {
    const fixture = createFixture();
    const failure: GatewayStreamFailure = {
      ok: false,
      category: 'network',
      message: 'The provider endpoint could not be reached',
      httpStatus: null,
      requestId: null,
      text: null,
      ttftMs: null,
      totalMs: 15,
      usage: null,
      providerCost: null,
    };
    const { gateway } = streamingGateway([], failure);
    const runner = createRunner(fixture, gateway);
    await runner.execute(DISPATCH);

    const request = fixture.completerExecute.mock.calls[0]?.[0] as CompleteResultRequest;
    expect(request.outcome).toMatchObject({
      kind: 'failed',
      message: 'The provider endpoint could not be reached',
      totalMs: 15,
    });
    const failed = request.outcome as Extract<CompleteResultRequest['outcome'], { kind: 'failed' }>;
    expect(failed.category.value).toBe('network');
  });

  it('completes the result as timed out when the gateway reports a timeout', async () => {
    const fixture = createFixture();
    const failure: GatewayStreamFailure = {
      ok: false,
      category: 'timeout',
      message: 'The request was aborted after the configured timeout',
      httpStatus: null,
      requestId: null,
      text: 'partial',
      ttftMs: 90,
      totalMs: 120000,
      usage: null,
      providerCost: null,
    };
    const { gateway } = streamingGateway([], failure);
    const runner = createRunner(fixture, gateway);
    await runner.execute(DISPATCH);

    const request = fixture.completerExecute.mock.calls[0]?.[0] as CompleteResultRequest;
    expect(request.outcome).toMatchObject({
      kind: 'timedOut',
      responseText: 'partial',
      ttftMs: 90,
      totalMs: 120000,
    });
  });

  it('publishes a post-commit result.updated event for every persisted checkpoint', async () => {
    const fixture = createFixture();
    const { gateway } = streamingGateway(['a', 'ab'], successResult());
    const runner = createRunner(fixture, gateway);
    await runner.execute(DISPATCH);

    const updated = fixture.eventBus.published.filter(
      (event) => event.eventName === 'benchmarking.benchmark-result.updated',
    );
    expect(updated.length).toBeGreaterThanOrEqual(1);
    const running = updated[0]?.payload as { status: string; responseText: string | null; revision: number; benchmarkRevision: number };
    expect(running.status).toBe('running');
    expect(running.responseText).toBeNull();
    expect(running.revision).toBe(1);
    expect(running.benchmarkRevision).toBe(0);
    expect(JSON.stringify(updated)).not.toContain(DISPATCH.request.apiKeyEnv);
  });

  it('persists throttled streaming checkpoints without blocking the stream loop', async () => {
    const fixture = createFixture();
    const clock = fixture.clock;
    const throttledGateway: ChatCompletionsGateway = {
      async execute(request) {
        clock.monotonic = 2000;
        request.onProgress?.('a');
        clock.monotonic = 2100;
        request.onProgress?.('ab');
        clock.monotonic = 3400;
        request.onProgress?.('abc');
        return successResult({ text: 'abc', firstTextAtMs: 2000, endedAtMs: 4000 });
      },
    };
    const runner = createRunner(fixture, throttledGateway);
    await runner.execute(DISPATCH);

    const checkpoints = fixture.repository.checkpoints;
    expect(checkpoints.some((result) => result.statusValue === 'streaming')).toBe(true);
    const textCheckpoints = checkpoints.filter((result) => result.responseTextValue !== null);
    expect(textCheckpoints.length).toBe(2);
    expect(textCheckpoints[0]?.responseTextValue).toBe('a');
    expect(textCheckpoints[1]?.responseTextValue).toBe('abc');
    expect(fixture.completerExecute).toHaveBeenCalledTimes(1);
  });

  it('reports and survives a missing benchmark without rejecting', async () => {
    const fixture = createFixture();
    fixture.repository.willFind(BENCHMARK_ID, null);
    const { gateway } = streamingGateway([], successResult());
    const onUnhandledFailure = vi.fn();
    const runner = createRunner(fixture, gateway, onUnhandledFailure);
    await expect(runner.execute(DISPATCH)).resolves.toBeUndefined();
    expect(onUnhandledFailure).toHaveBeenCalledTimes(1);
    expect(fixture.completerExecute).not.toHaveBeenCalled();
  });

  it('marks the result failed as unknown when an unexpected error escapes the run', async () => {
    const fixture = createFixture();
    const failingGateway: ChatCompletionsGateway = {
      async execute() {
        throw new Error('catastrophic gateway crash');
      },
    };
    const runner = createRunner(fixture, failingGateway, vi.fn());
    await expect(runner.execute(DISPATCH)).resolves.toBeUndefined();

    const request = fixture.completerExecute.mock.calls[0]?.[0] as CompleteResultRequest;
    expect(request.outcome.kind).toBe('failed');
    expect(request.outcome).toMatchObject({
      message: 'The attempt failed for an unexpected server reason',
    });
    const failed = request.outcome as Extract<CompleteResultRequest['outcome'], { kind: 'failed' }>;
    expect(failed.category.value).toBe('unknown');
  });
});
