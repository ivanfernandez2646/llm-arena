import type { BenchmarkResource, BenchmarkResultResource } from '../../pages/api/benchmarks/benchmarkResource';

export type StreamConnectionState = 'connecting' | 'live' | 'lost' | 'closed';

export interface ResultStreamFrame {
  id: string;
  benchmarkId: string;
  status: BenchmarkResultResource['status'];
  responseText: string | null;
  error: BenchmarkResultResource['error'];
  ttftMs: number | null;
  totalMs: number | null;
  generationTps: string | null;
  usage: BenchmarkResultResource['usage'];
  estimatedCost: BenchmarkResultResource['estimatedCost'];
  revision: number;
}

export interface BenchmarkUpdateFrame {
  id: string;
  status: BenchmarkResource['status'];
  finishedAt: string | null;
  revision: number;
}

export interface BenchmarkStreamState {
  benchmark: BenchmarkResource | null;
  connection: StreamConnectionState;
}

export interface BenchmarkStreamHandle {
  close(): void;
  reconnect(): void;
}

export interface CreateBenchmarkStreamOptions {
  benchmarkId: string;
  eventSourceFactory: (url: string) => EventSource;
  onChange: (state: BenchmarkStreamState) => void;
}

export function createBenchmarkStream(options: CreateBenchmarkStreamOptions): BenchmarkStreamHandle {
  let source: EventSource | null = null;
  let benchmark: BenchmarkResource | null = null;
  let connection: StreamConnectionState = 'connecting';
  let disposed = false;

  const emit = (): void => {
    options.onChange({ benchmark, connection });
  };

  const closeSource = (): void => {
    if (source !== null) {
      source.close();
      source = null;
    }
  };

  const applyFrame = (type: string, dataJson: string): void => {
    if (disposed) return;
    if (type === 'benchmark.snapshot') {
      const snapshot = JSON.parse(dataJson) as BenchmarkResource;
      if (benchmark !== null && snapshot.revision < benchmark.revision) return;
      benchmark = snapshot;
      if (snapshot.status !== 'running') {
        connection = 'closed';
        closeSource();
      }
      emit();
      return;
    }
    if (benchmark === null) return;
    if (type === 'result.updated') {
      const frame = JSON.parse(dataJson) as ResultStreamFrame;
      const existing = benchmark.results.find((result) => result.id === frame.id);
      if (existing === undefined || frame.revision <= existing.revision) return;
      benchmark = {
        ...benchmark,
        results: benchmark.results.map((result) =>
          result.id === frame.id ? mergeResult(result, frame) : result,
        ),
      };
      emit();
      return;
    }
    if (type === 'benchmark.updated' || type === 'benchmark.completed') {
      const frame = JSON.parse(dataJson) as BenchmarkUpdateFrame;
      if (frame.revision <= benchmark.revision) return;
      benchmark = {
        ...benchmark,
        status: frame.status,
        finishedAt: frame.finishedAt,
        revision: frame.revision,
      };
      if (type === 'benchmark.completed') {
        connection = 'closed';
        closeSource();
      }
      emit();
    }
  };

  const open = (): void => {
    closeSource();
    connection = 'connecting';
    source = options.eventSourceFactory(
      `/api/benchmarks/${encodeURIComponent(options.benchmarkId)}/events`,
    );
    source.addEventListener('open', () => {
      if (connection !== 'closed') {
        connection = 'live';
        emit();
      }
    });
    for (const type of [
      'benchmark.snapshot',
      'result.updated',
      'benchmark.updated',
      'benchmark.completed',
    ]) {
      source.addEventListener(type, (event) => {
        applyFrame(type, (event as MessageEvent<string>).data);
      });
    }
    source.addEventListener('error', () => {
      // Reconnection is explicit only: close the source so the browser never
      // auto-reconnects and duplicate streams stay impossible.
      closeSource();
      if (connection !== 'closed') {
        connection = 'lost';
        emit();
      }
    });
  };

  open();

  return {
    close: () => {
      disposed = true;
      closeSource();
    },
    reconnect: () => {
      if (disposed || connection === 'closed') return;
      open();
    },
  };
}

function mergeResult(result: BenchmarkResultResource, frame: ResultStreamFrame): BenchmarkResultResource {
  return {
    ...result,
    status: frame.status,
    responseText: frame.responseText,
    error: frame.error,
    ttftMs: frame.ttftMs,
    totalMs: frame.totalMs,
    generationTps: frame.generationTps,
    usage: frame.usage,
    estimatedCost: frame.estimatedCost,
    revision: frame.revision,
  };
}
