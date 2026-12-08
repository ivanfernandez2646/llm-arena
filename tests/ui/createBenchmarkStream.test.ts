import { describe, expect, it, vi } from 'vitest';
import {
  createBenchmarkStream,
  type BenchmarkStreamState,
} from '../../src/ui/hooks/createBenchmarkStream';
import type { BenchmarkResource } from '../../src/pages/api/benchmarks/benchmarkResource';

const BENCHMARK_ID = '11111111-1111-4111-8111-111111111111';
const RESULT_ID = '22222222-2222-4222-8222-222222222222';

interface ListenerRecord {
  type: string;
  listener: (event: { data?: string }) => void;
}

class FakeEventSource {
  static lastInstance: FakeEventSource | null = null;
  static instances: FakeEventSource[] = [];

  readonly url: string;
  readonly listeners: ListenerRecord[] = [];
  closed = false;

  constructor(url: string) {
    this.url = url;
    FakeEventSource.instances.push(this);
    FakeEventSource.lastInstance = this;
  }

  addEventListener(type: string, listener: (event: { data?: string }) => void): void {
    this.listeners.push({ type, listener });
  }

  close(): void {
    this.closed = true;
  }

  emit(type: string, data: string): void {
    for (const record of this.listeners) {
      if (record.type === type) {
        record.listener({ data });
      }
    }
  }
}

const STREAM_URL = `/api/benchmarks/${BENCHMARK_ID}/events`;

function snapshotResource(overrides: Partial<BenchmarkResource> = {}): BenchmarkResource {
  return {
    id: BENCHMARK_ID,
    prompt: 'Explain streaming',
    commonSettings: {},
    status: 'running',
    startedAt: '2026-12-08T10:00:00.000Z',
    finishedAt: null,
    revision: 0,
    createdAt: '2026-12-08T10:00:00.000Z',
    results: [
      {
        id: RESULT_ID,
        benchmarkId: BENCHMARK_ID,
        modelId: null,
        providerName: 'Host',
        providerProtocol: 'openai_chat_completions',
        modelDisplayName: 'Model',
        externalModelId: 'model-x',
        priceId: null,
        inputRate: null,
        outputRate: null,
        status: 'pending',
        responseText: null,
        error: null,
        ttftMs: null,
        totalMs: null,
        generationTps: null,
        usage: { inputTokens: null, outputTokens: null, source: 'none' },
        estimatedCost: { amount: null, state: 'unavailable', reason: null },
        providerReportedCost: null,
        startedAt: null,
        finishedAt: null,
        revision: 0,
        createdAt: '2026-12-08T10:00:00.000Z',
        updatedAt: '2026-12-08T10:00:00.000Z',
      },
    ],
    ...overrides,
  };
}

function resultFrame(revision: number, overrides: Record<string, unknown> = {}): string {
  return JSON.stringify({
    id: RESULT_ID,
    benchmarkId: BENCHMARK_ID,
    status: 'streaming',
    responseText: 'partial text',
    error: null,
    ttftMs: null,
    totalMs: null,
    generationTps: null,
    usage: { inputTokens: null, outputTokens: null, source: 'none' },
    estimatedCost: { amount: null, state: 'unavailable', reason: null },
    revision,
    ...overrides,
  });
}

interface Harness {
  states: BenchmarkStreamState[];
  handle: ReturnType<typeof createBenchmarkStream>;
  lastSource: () => FakeEventSource;
}

function createHarness(): Harness {
  FakeEventSource.instances = [];
  FakeEventSource.lastInstance = null;
  const states: BenchmarkStreamState[] = [];
  const handle = createBenchmarkStream({
    benchmarkId: BENCHMARK_ID,
    eventSourceFactory: (url) => new FakeEventSource(url) as unknown as EventSource,
    onChange: (state) => states.push(state),
  });
  return {
    states,
    handle,
    lastSource: () => {
      const source = FakeEventSource.lastInstance;
      if (source === null) {
        throw new Error('no EventSource was created');
      }
      return source;
    },
  };
}

describe('createBenchmarkStream', () => {
  it('opens the events endpoint and reaches live on open', () => {
    const harness = createHarness();
    expect(harness.lastSource().url).toBe(STREAM_URL);

    harness.lastSource().emit('open', '');
    expect(harness.states.at(-1)?.connection).toBe('live');
  });

  it('applies the snapshot first and keeps results independent', () => {
    const harness = createHarness();
    harness.lastSource().emit('benchmark.snapshot', JSON.stringify(snapshotResource()));

    expect(harness.states.at(-1)?.benchmark?.status).toBe('running');
    expect(harness.states.at(-1)?.benchmark?.results[0]?.status).toBe('pending');
  });

  it('merges result frames by id and ignores stale or duplicate revisions', () => {
    const harness = createHarness();
    harness.lastSource().emit('benchmark.snapshot', JSON.stringify(snapshotResource()));
    harness.lastSource().emit('result.updated', resultFrame(1));
    harness.lastSource().emit('result.updated', resultFrame(1));
    harness.lastSource().emit('result.updated', resultFrame(0));

    const result = harness.states.at(-1)?.benchmark?.results[0];
    expect(result?.status).toBe('streaming');
    expect(result?.revision).toBe(1);
    expect(result?.responseText).toBe('partial text');
  });

  it('finalizes the aggregate on benchmark.completed and closes the source exactly once', () => {
    const harness = createHarness();
    harness.lastSource().emit('benchmark.snapshot', JSON.stringify(snapshotResource()));
    harness.lastSource().emit('result.updated', resultFrame(1, { status: 'succeeded', responseText: 'done' }));
    harness.lastSource().emit(
      'benchmark.completed',
      JSON.stringify({ id: BENCHMARK_ID, status: 'succeeded', finishedAt: '2026-12-08T10:01:00.000Z', revision: 1 }),
    );

    expect(harness.states.at(-1)?.connection).toBe('closed');
    expect(harness.states.at(-1)?.benchmark?.status).toBe('succeeded');
    expect(harness.lastSource().closed).toBe(true);
    expect(FakeEventSource.instances).toHaveLength(1);
  });

  it('ignores aggregate frames that do not advance the benchmark revision', () => {
    const harness = createHarness();
    harness.lastSource().emit('benchmark.snapshot', JSON.stringify(snapshotResource({ revision: 3 })));
    harness.lastSource().emit(
      'benchmark.updated',
      JSON.stringify({ id: BENCHMARK_ID, status: 'failed', finishedAt: null, revision: 2 }),
    );

    expect(harness.states).toHaveLength(1);
    expect(harness.states[0]?.benchmark?.revision).toBe(3);
  });

  it('treats a terminal snapshot as final: closes without reconnecting', () => {
    const harness = createHarness();
    harness.lastSource().emit(
      'benchmark.snapshot',
      JSON.stringify(snapshotResource({ status: 'failed', revision: 5 })),
    );

    expect(harness.states.at(-1)?.connection).toBe('closed');
    expect(harness.lastSource().closed).toBe(true);
  });

  it('closes the source on error and exposes explicit reconnect with a fresh stream', () => {
    const harness = createHarness();
    harness.lastSource().emit('benchmark.snapshot', JSON.stringify(snapshotResource()));
    harness.lastSource().emit('error', '');

    expect(harness.states.at(-1)?.connection).toBe('lost');
    expect(harness.lastSource().closed).toBe(true);
    expect(harness.states.at(-1)?.benchmark).not.toBeNull();

    harness.handle.reconnect();

    expect(FakeEventSource.instances).toHaveLength(2);
    expect(harness.lastSource().closed).toBe(false);
  });

  it('stops reporting changes and refuses reconnect after close', () => {
    const harness = createHarness();
    harness.handle.close();
    harness.lastSource().emit('benchmark.snapshot', JSON.stringify(snapshotResource()));
    harness.handle.reconnect();

    expect(harness.states).toHaveLength(0);
    expect(harness.lastSource().closed).toBe(true);
    expect(FakeEventSource.instances).toHaveLength(1);
  });

  it('skips frames that arrive before the snapshot', () => {
    const harness = createHarness();
    harness.lastSource().emit('result.updated', resultFrame(9));

    expect(harness.states).toHaveLength(0);
  });

  it('keeps heartbeats invisible to the state', () => {
    const harness = createHarness();
    harness.lastSource().emit('benchmark.snapshot', JSON.stringify(snapshotResource()));
    harness.lastSource().emit('heartbeat', '{}');

    expect(harness.states.at(-1)?.connection).not.toBe('lost');
    expect(harness.states).toHaveLength(1);
  });
});
