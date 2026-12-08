import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import useSWR from 'swr';
import { createBenchmark, fetchCatalogItems } from '../../api/client';
import { toBenchmark } from '../../api/benchmarkMapper';
import { toCatalog } from '../../api/catalogMapper';
import { useBenchmarkStream } from '../../hooks/useBenchmarkStream';
import type { Benchmark, Catalog, RunRequest } from '../../domain/types';
import { ComposerScreen } from './ComposerScreen';

const EMPTY_CATALOG: Catalog = { providers: [], models: [], prices: [] };

export default function ComposerApp() {
  const [benchmarks, setBenchmarks] = useState<Benchmark[]>([]);
  const [activeBenchmarkId, setActiveBenchmarkId] = useState<string | null>(null);
  const [isRunning, setIsRunning] = useState(false);
  const [runError, setRunError] = useState<string | null>(null);
  const [announcement, setAnnouncement] = useState<string | null>(null);
  const announcedIdsRef = useRef<Set<string>>(new Set());

  const { data: liveCatalogItems } = useSWR('catalog-items', fetchCatalogItems);
  const liveCatalog = useMemo(
    () => (liveCatalogItems ? toCatalog(liveCatalogItems) : EMPTY_CATALOG),
    [liveCatalogItems],
  );

  const stream = useBenchmarkStream(activeBenchmarkId);

  const streamedBenchmark = useMemo(
    () => (stream.benchmark === null ? null : toBenchmark(stream.benchmark)),
    [stream.benchmark],
  );

  useEffect(() => {
    if (streamedBenchmark === null) return;
    setBenchmarks(previous => {
      const exists = previous.some(benchmark => benchmark.id === streamedBenchmark.id);
      return exists
        ? previous.map(benchmark => (benchmark.id === streamedBenchmark.id ? streamedBenchmark : benchmark))
        : [streamedBenchmark, ...previous];
    });
    if (streamedBenchmark.status === 'running') {
      setIsRunning(true);
      return;
    }
    if (!announcedIdsRef.current.has(streamedBenchmark.id)) {
      announcedIdsRef.current.add(streamedBenchmark.id);
      setAnnouncement(
        streamedBenchmark.status === 'succeeded'
          ? 'Comparison finished. Every model succeeded.'
          : `Comparison finished with status ${streamedBenchmark.status}.`,
      );
    }
    setIsRunning(false);
  }, [streamedBenchmark]);

  const startRun = useCallback(async (request: RunRequest) => {
    setRunError(null);
    setIsRunning(true);
    try {
      const created = toBenchmark(await createBenchmark(request.prompt, request.modelIds));
      setBenchmarks(previous => [created, ...previous]);
      setActiveBenchmarkId(created.id);
    } catch {
      setRunError('The comparison could not start. Check the selected model and try again.');
      setIsRunning(false);
    }
  }, []);

  const activeBenchmark = benchmarks.find(benchmark => benchmark.id === activeBenchmarkId) ?? null;

  return (
    <>
      <p role="status" aria-live="polite" className="sr-only">
        {announcement}
      </p>
      <ComposerScreen
        catalog={liveCatalog}
        benchmark={activeBenchmark}
        connection={stream.connection === 'lost' ? 'lost' : null}
        isRunning={isRunning}
        runError={runError}
        onStart={startRun}
        onReconnect={stream.reconnect}
      />
    </>
  );
}
