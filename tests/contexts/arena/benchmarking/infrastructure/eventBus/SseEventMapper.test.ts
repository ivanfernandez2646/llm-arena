import { describe, expect, it } from 'vitest';
import { SseEventMapper } from '../../../../../../src/contexts/arena/benchmarking/infrastructure/eventBus/SseEventMapper';
import { BenchmarkUpdatedDomainEvent } from '../../../../../../src/contexts/arena/benchmarking/domain/BenchmarkUpdatedDomainEvent';
import { BenchmarkCompletedDomainEvent } from '../../../../../../src/contexts/arena/benchmarking/domain/BenchmarkCompletedDomainEvent';
import { BenchmarkResultCompletedDomainEvent } from '../../../../../../src/contexts/arena/benchmarking/domain/BenchmarkResultCompletedDomainEvent';
import { BenchmarkResultUpdatedDomainEvent } from '../../../../../../src/contexts/arena/benchmarking/domain/BenchmarkResultUpdatedDomainEvent';
import type { BenchmarkResource } from '../../../../../../src/pages/api/benchmarks/benchmarkResource';
import { BenchmarkMother } from '../../domain/Benchmark.mother';

const BENCHMARK_ID = '11111111-1111-4111-8111-111111111111';
const RESULT_ID = '22222222-2222-4222-8222-222222222222';
const OCCURRED_ON = '2026-12-08T10:00:00.000Z';

describe('SseEventMapper', () => {
  it('wraps a REST-shaped resource into a benchmark.snapshot frame', () => {
    const resource = {
      ...BenchmarkMother.random(),
      revision: 4,
    } as unknown as BenchmarkResource;

    const frame = SseEventMapper.benchmarkSnapshot(resource);

    expect(frame.event).toBe('benchmark.snapshot');
    expect(JSON.parse(frame.data)).toEqual(resource);
  });

  it('projects a result checkpoint into a result.updated frame with revisions and safe fields', () => {
    const event = BenchmarkResultUpdatedDomainEvent.create(
      {
        benchmarkId: BENCHMARK_ID,
        resultId: RESULT_ID,
        status: 'streaming',
        responseText: 'partial',
        error: null,
        ttftMs: 120,
        totalMs: null,
        generationTps: null,
        inputTokens: null,
        outputTokens: null,
        usageSource: 'none',
        estimatedCost: { amount: null, state: 'unavailable', reason: null },
        revision: 3,
        benchmarkRevision: 0,
      },
      OCCURRED_ON,
    );

    const frame = SseEventMapper.fromDomainEvent(event);

    expect(frame?.event).toBe('result.updated');
    expect(JSON.parse(frame?.data ?? '{}')).toMatchObject({
      id: RESULT_ID,
      benchmarkId: BENCHMARK_ID,
      status: 'streaming',
      responseText: 'partial',
      usage: { inputTokens: null, outputTokens: null, source: 'none' },
      revision: 3,
    });
  });

  it('projects a terminal completion into a result.updated frame carrying final text and error', () => {
    const event = BenchmarkResultCompletedDomainEvent.create(
      {
        resultId: RESULT_ID,
        benchmarkId: BENCHMARK_ID,
        benchmarkStartedAt: OCCURRED_ON,
        modelId: null,
        providerId: null,
        providerNameSnapshot: 'Host',
        modelDisplayNameSnapshot: 'Model',
        status: 'failed',
        responseText: 'partial',
        errorCategory: 'authentication',
        errorMessage: 'The provider rejected the credential',
        providerHttpStatus: 401,
        providerRequestId: 'req_1',
        ttftMs: null,
        totalMs: 40,
        generationTps: null,
        inputTokens: null,
        outputTokens: null,
        usageSource: 'none',
        estimatedCost: { amount: null, state: 'unavailable', reason: 'no_usage' },
        revision: 4,
      },
      OCCURRED_ON,
    );

    const frame = SseEventMapper.fromDomainEvent(event);

    expect(frame?.event).toBe('result.updated');
    expect(JSON.parse(frame?.data ?? '{}')).toMatchObject({
      id: RESULT_ID,
      status: 'failed',
      responseText: 'partial',
      error: { category: 'authentication', message: 'The provider rejected the credential', httpStatus: 401 },
      revision: 4,
    });
  });

  it('maps aggregate updates and completion to their frames', () => {
    const updated = SseEventMapper.fromDomainEvent(
      BenchmarkUpdatedDomainEvent.create(
        { benchmarkId: BENCHMARK_ID, status: 'running', finishedAt: null, revision: 2 },
        OCCURRED_ON,
      ),
    );
    const completed = SseEventMapper.fromDomainEvent(
      BenchmarkCompletedDomainEvent.create(
        { benchmarkId: BENCHMARK_ID, status: 'partial_failure', finishedAt: OCCURRED_ON, revision: 3 },
        OCCURRED_ON,
      ),
    );

    expect(updated?.event).toBe('benchmark.updated');
    expect(JSON.parse(updated?.data ?? '{}')).toMatchObject({ id: BENCHMARK_ID, status: 'running', revision: 2 });
    expect(completed?.event).toBe('benchmark.completed');
    expect(JSON.parse(completed?.data ?? '{}')).toMatchObject({
      id: BENCHMARK_ID,
      status: 'partial_failure',
      revision: 3,
    });
  });

  it('serializes frames to the SSE wire format and keeps heartbeats domain-free', () => {
    expect(SseEventMapper.toWire({ event: 'benchmark.completed', data: '{"id":"x"}' })).toBe(
      'event: benchmark.completed\ndata: {"id":"x"}\n\n',
    );
    const heartbeat = SseEventMapper.heartbeat();
    expect(heartbeat).toEqual({ event: 'heartbeat', data: '{}' });
    expect(SseEventMapper.toWire(heartbeat)).toBe('event: heartbeat\ndata: {}\n\n');
  });

  it('keeps newlines inside data escaped so one frame is always exactly one SSE event', () => {
    const wire = SseEventMapper.toWire({
      event: 'result.updated',
      data: JSON.stringify({ responseText: 'line one\nline two' }),
    });
    expect(wire.match(/^data: .*/gm)).toHaveLength(1);
    expect(wire).toBe('event: result.updated\ndata: {"responseText":"line one\\nline two"}\n\n');
  });

  it('returns null for events outside the SSE projection', () => {
    expect(SseEventMapper.fromDomainEvent({ eventName: 'other.event' } as never)).toBeNull();
  });
});
