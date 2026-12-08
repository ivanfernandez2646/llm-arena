import { useEffect, useState } from 'react';
import useSWR from 'swr';
import { ApiRequestError, fetchBenchmark, fetchBenchmarks } from '../../api/client';
import { toBenchmark, toBenchmarkSummary } from '../../api/benchmarkMapper';
import { useBenchmarkStream } from '../../hooks/useBenchmarkStream';
import type { Benchmark, BenchmarkSummary } from '../../domain/types';
import { NotFoundState } from '../../components/NotFoundState';
import {
  HistoryDetailScreen,
  HistoryErrorState,
  HistoryListScreen,
  HistoryLoadingState,
} from './HistoryScreen';
import { applyPageChange, applyStatusChange, type HistoryListState } from './historyListState';

interface HistoryAppProps {
  benchmarkId?: string | null;
}

export default function HistoryApp({ benchmarkId = null }: HistoryAppProps) {
  if (benchmarkId !== null && benchmarkId !== '') {
    return <HistoryDetailApp benchmarkId={benchmarkId} />;
  }
  return <HistoryListApp />;
}

function HistoryListApp() {
  const [state, setState] = useState<HistoryListState>({ page: 1, status: null });

  const { data, error, isLoading, mutate } = useSWR(
    ['benchmarks', state.page, state.status],
    () => fetchBenchmarks({ page: state.page, status: state.status }),
  );

  useEffect(() => {
    if (data !== undefined) {
      setState(current => applyPageChange(current, current.page, data.totalPages));
    }
  }, [data]);

  const summaries: BenchmarkSummary[] = (data?.items ?? []).map(toBenchmarkSummary);
  const totalPages = data?.totalPages ?? 1;

  return (
    <HistoryListScreen
      summaries={summaries}
      state={state}
      totalPages={totalPages}
      isLoading={isLoading}
      hasError={error !== undefined && data === undefined}
      onPageChange={page => setState(current => applyPageChange(current, page, totalPages))}
      onStatusChange={status => setState(current => applyStatusChange(current, status))}
      onRetry={() => {
        void mutate();
      }}
    />
  );
}

function HistoryDetailApp({ benchmarkId }: { benchmarkId: string }) {
  const { data, error, isLoading, mutate } = useSWR(
    ['benchmark', benchmarkId],
    () => fetchBenchmark(benchmarkId),
  );

  const fetched: Benchmark | null = data === undefined ? null : toBenchmark(data);
  const isLive = fetched?.status === 'running';
  const stream = useBenchmarkStream(isLive ? benchmarkId : null);
  const streamed = stream.benchmark === null ? null : toBenchmark(stream.benchmark);
  const benchmark = streamed ?? fetched;

  if (isLoading) {
    return <HistoryLoadingState />;
  }
  if (error !== undefined) {
    if (error instanceof ApiRequestError && error.status === 404) {
      return (
        <NotFoundState
          title="Benchmark not found"
          description={`No benchmark with the id ${benchmarkId} exists in this history.`}
        />
      );
    }
    return (
      <HistoryErrorState
        onRetry={() => {
          void mutate();
        }}
      />
    );
  }
  if (benchmark === null) {
    return <HistoryLoadingState />;
  }

  return (
    <HistoryDetailScreen
      benchmark={benchmark}
      connection={stream.connection === 'lost' ? 'lost' : null}
      onReconnect={stream.reconnect}
    />
  );
}
