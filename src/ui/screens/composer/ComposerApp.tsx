import { useCallback, useMemo, useState } from 'react';
import useSWR from 'swr';
import { createBenchmark, fetchCatalogItems, pollBenchmark } from '../../api/client';
import { toBenchmark } from '../../api/benchmarkMapper';
import { toCatalog } from '../../api/catalogMapper';
import type { Benchmark, Catalog, RunRequest } from '../../domain/types';
import { ComposerScreen } from './ComposerScreen';

const EMPTY_CATALOG: Catalog = { providers: [], models: [], prices: [] };

export default function ComposerApp() {
  const [benchmarks, setBenchmarks] = useState<Benchmark[]>([]);
  const [activeBenchmarkId, setActiveBenchmarkId] = useState<string | null>(null);
  const [isRunning, setIsRunning] = useState(false);
  const [runError, setRunError] = useState<string | null>(null);

  const { data: liveCatalogItems } = useSWR('catalog-items', fetchCatalogItems);
  const liveCatalog = useMemo(
    () => (liveCatalogItems ? toCatalog(liveCatalogItems) : EMPTY_CATALOG),
    [liveCatalogItems],
  );

  const activeBenchmark = benchmarks.find(benchmark => benchmark.id === activeBenchmarkId) ?? null;

  const startRun = useCallback(async (request: RunRequest) => {
    const [modelId] = request.modelIds;
    if (!modelId) return;

    setRunError(null);
    setIsRunning(true);
    try {
      const created = toBenchmark(await createBenchmark(request.prompt, modelId));
      setBenchmarks(previous => [created, ...previous]);
      setActiveBenchmarkId(created.id);

      pollBenchmark(
        created.id,
        updated => {
          const next = toBenchmark(updated);
          setBenchmarks(previous => previous.map(benchmark => (benchmark.id === next.id ? next : benchmark)));
          if (next.status !== 'running') setIsRunning(false);
        },
        () => {
          setRunError('Lost contact with the server while the comparison was running. Check the history later.');
          setIsRunning(false);
        },
      );
    } catch {
      setRunError('The comparison could not start. Check the selected model and try again.');
      setIsRunning(false);
    }
  }, []);

  return (
    <ComposerScreen
      catalog={liveCatalog}
      benchmark={activeBenchmark}
      isRunning={isRunning}
      runError={runError}
      onStart={startRun}
    />
  );
}
