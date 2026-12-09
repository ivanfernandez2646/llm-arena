import { describe, expect, it } from 'vitest';
import { ResultSampleProjector } from '../../../../../../src/contexts/arena/analytics/application/project/ResultSampleProjector';
import { AnalyticsSampleRepositoryMock } from '../../../../../../src/contexts/arena/analytics/application/__mocks__/AnalyticsSampleRepositoryMock';
import { ClockMock } from '../../../../../../src/contexts/arena/shared/domain/__mocks__/ClockMock';
import { BenchmarkResultCompletedDomainEvent } from '../../../../../../src/contexts/arena/benchmarking/domain/BenchmarkResultCompletedDomainEvent';
import type { BenchmarkResultCompletedDomainEventPayload } from '../../../../../../src/contexts/arena/benchmarking/domain/BenchmarkResultCompletedDomainEvent';
import { BenchmarkUpdatedDomainEvent } from '../../../../../../src/contexts/arena/benchmarking/domain/BenchmarkUpdatedDomainEvent';

const OCCURRED_ON = '2026-12-09T10:00:00.000Z';
const PROJECTED_AT = '2026-12-09T10:00:01.000Z';

function payload(overrides: Partial<BenchmarkResultCompletedDomainEventPayload> = {}): BenchmarkResultCompletedDomainEventPayload {
  return {
    resultId: overrides.resultId ?? 'result-1',
    benchmarkId: overrides.benchmarkId ?? 'benchmark-1',
    benchmarkStartedAt: overrides.benchmarkStartedAt ?? '2026-12-09T09:00:00.000Z',
    modelId: overrides.modelId ?? 'model-1',
    providerId: overrides.providerId ?? 'provider-1',
    providerNameSnapshot: overrides.providerNameSnapshot ?? 'Provider One',
    modelDisplayNameSnapshot: overrides.modelDisplayNameSnapshot ?? 'Alpha Model',
    status: overrides.status ?? 'succeeded',
    responseText: overrides.responseText ?? 'Paris',
    errorCategory: overrides.errorCategory ?? null,
    errorMessage: overrides.errorMessage ?? null,
    providerHttpStatus: overrides.providerHttpStatus ?? null,
    providerRequestId: overrides.providerRequestId ?? null,
    ttftMs: overrides.ttftMs ?? 120,
    totalMs: overrides.totalMs ?? 2000,
    generationTps: overrides.generationTps ?? '25',
    inputTokens: overrides.inputTokens ?? 10,
    outputTokens: overrides.outputTokens ?? 50,
    usageSource: overrides.usageSource ?? 'provider_reported',
    estimatedCost: overrides.estimatedCost ?? { amount: '0.0000795', state: 'calculated', reason: null },
    revision: overrides.revision ?? 3,
  };
}

interface Fixture {
  repository: AnalyticsSampleRepositoryMock;
  projector: ResultSampleProjector;
  loggedErrors: string[];
}

function createFixture(): Fixture {
  const repository = new AnalyticsSampleRepositoryMock();
  const loggedErrors: string[] = [];
  const projector = new ResultSampleProjector({
    repository,
    clock: new ClockMock(PROJECTED_AT),
    logger: { error: (message: string) => loggedErrors.push(message) },
  });
  return { repository, projector, loggedErrors };
}

describe('ResultSampleProjector', () => {
  it('subscribes only to the benchmark result completed event', () => {
    const { projector } = createFixture();
    expect(projector.subscribedTo()).toEqual(['benchmarking.benchmark-result.completed']);
  });

  it('projects one terminal event into exactly one sample with the projected metrics', async () => {
    const { repository, projector } = createFixture();
    await projector.on(BenchmarkResultCompletedDomainEvent.create(payload(), OCCURRED_ON));

    const stored = repository.storedSamples();
    expect(stored).toHaveLength(1);
    const primitives = stored[0]?.toPrimitives();
    expect(primitives).toEqual({
      resultId: 'result-1',
      benchmarkId: 'benchmark-1',
      benchmarkStartedAt: '2026-12-09T09:00:00.000Z',
      modelId: 'model-1',
      providerId: 'provider-1',
      providerNameSnapshot: 'Provider One',
      modelDisplayNameSnapshot: 'Alpha Model',
      status: 'succeeded',
      errorCategory: null,
      ttftMs: 120,
      totalMs: 2000,
      generationTps: '25',
      inputTokens: 10,
      outputTokens: 50,
      estimatedCostUsd: '0.0000795',
      costState: 'calculated',
      sourceRevision: 3,
      projectedAt: PROJECTED_AT,
    });
  });

  it('never stores the response text, error message, provider HTTP status or request id', async () => {
    const { repository, projector } = createFixture();
    await projector.on(
      BenchmarkResultCompletedDomainEvent.create(
        payload({ status: 'failed', errorCategory: 'rate_limit', errorMessage: 'Too many requests', providerHttpStatus: 429, providerRequestId: 'req-1' }),
        OCCURRED_ON,
      ),
    );

    const primitives = repository.storedSamples()[0]?.toPrimitives();
    const keys = Object.keys(primitives ?? {});
    expect(keys).not.toContain('responseText');
    expect(keys).not.toContain('errorMessage');
    expect(keys).not.toContain('providerHttpStatus');
    expect(keys).not.toContain('providerRequestId');
    expect(JSON.stringify(primitives)).not.toContain('Paris');
  });

  it('keeps a duplicate event idempotent so the stored sample is not duplicated', async () => {
    const { repository, projector } = createFixture();
    const event = BenchmarkResultCompletedDomainEvent.create(payload(), OCCURRED_ON);
    await projector.on(event);
    await projector.on(BenchmarkResultCompletedDomainEvent.create(payload(), OCCURRED_ON));

    expect(repository.storedSamples()).toHaveLength(1);
  });

  it('keeps the newer sample when an older revision arrives afterwards', async () => {
    const { repository, projector } = createFixture();
    await projector.on(
      BenchmarkResultCompletedDomainEvent.create(payload({ revision: 5, estimatedCost: { amount: '0.001', state: 'calculated', reason: null } }), OCCURRED_ON),
    );
    await projector.on(
      BenchmarkResultCompletedDomainEvent.create(payload({ revision: 3, estimatedCost: { amount: '0.0000795', state: 'calculated', reason: null } }), OCCURRED_ON),
    );

    const primitives = repository.storedSamples()[0]?.toPrimitives();
    expect(primitives?.sourceRevision).toBe(5);
    expect(primitives?.estimatedCostUsd).toBe('0.001');
  });

  it('ignores non-terminal statuses without storing any sample', async () => {
    const { repository, projector } = createFixture();
    for (const status of ['pending', 'running', 'streaming'] as const) {
      await projector.on(BenchmarkResultCompletedDomainEvent.create(payload({ status }), OCCURRED_ON));
    }
    expect(repository.storedSamples()).toHaveLength(0);
  });

  it('projects every terminal status', async () => {
    const { repository, projector } = createFixture();
    let index = 0;
    for (const status of ['succeeded', 'failed', 'timed_out', 'interrupted'] as const) {
      index += 1;
      await projector.on(BenchmarkResultCompletedDomainEvent.create(payload({ resultId: `result-${index}`, status }), OCCURRED_ON));
    }
    expect(repository.storedSamples()).toHaveLength(4);
    expect(repository.storedSamples().map((sample) => sample.status)).toEqual([
      'succeeded',
      'failed',
      'timed_out',
      'interrupted',
    ]);
  });

  it('logs a projection failure and never rejects the caller', async () => {
    const { loggedErrors } = createFixture();
    const failingRepository = {
      upsert: () => Promise.reject(new Error('database unavailable')),
      upsertMany: () => Promise.resolve(),
      search: () => Promise.resolve([]),
    };
    const failingProjector = new ResultSampleProjector({
      repository: failingRepository,
      clock: new ClockMock(PROJECTED_AT),
      logger: { error: (message: string) => loggedErrors.push(message) },
    });

    await expect(failingProjector.on(BenchmarkResultCompletedDomainEvent.create(payload(), OCCURRED_ON))).resolves.toBeUndefined();
    expect(loggedErrors).toHaveLength(1);
    expect(loggedErrors[0]).toContain('analytics sample projection failed');
    expect(loggedErrors[0]).toContain('result-1');
  });

  it('ignores events of a different type without storing any sample', async () => {
    const { repository, projector } = createFixture();
    const otherEvent = BenchmarkUpdatedDomainEvent.create(
      { benchmarkId: 'benchmark-1', status: 'running', finishedAt: null, revision: 1 },
      OCCURRED_ON,
    );
    await projector.on(otherEvent);
    expect(repository.storedSamples()).toHaveLength(0);
  });
});
