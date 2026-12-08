import { useCallback, useEffect, useState } from 'react';
import type { BenchmarkResource } from '../../pages/api/benchmarks/benchmarkResource';
import {
  createBenchmarkStream,
  type BenchmarkStreamHandle,
  type BenchmarkStreamState,
} from './createBenchmarkStream';

export interface UseBenchmarkStreamResult extends BenchmarkStreamState {
  reconnect: () => void;
}

export function useBenchmarkStream(benchmarkId: string | null): UseBenchmarkStreamResult {
  const [state, setState] = useState<BenchmarkStreamState>({
    benchmark: null,
    connection: 'connecting',
  });
  const [reconnectToken, setReconnectToken] = useState(0);

  useEffect(() => {
    if (benchmarkId === null) {
      setState({ benchmark: null, connection: 'connecting' });
      return;
    }
    let active = true;
    const stream = createBenchmarkStream({
      benchmarkId,
      eventSourceFactory: (url) => new EventSource(url),
      onChange: (next) => {
        if (active) setState(next);
      },
    });
    return () => {
      active = false;
      stream.close();
    };
  }, [benchmarkId, reconnectToken]);

  const reconnect = useCallback(() => {
    setReconnectToken((token) => token + 1);
  }, []);

  return { ...state, reconnect };
}
