import { useCallback, useMemo, useState } from 'react';
import useSWR from 'swr';
import { TopNav } from './components/TopNav';
import { NotFoundState } from './components/NotFoundState';
import { createBenchmark, fetchCatalogItems, pollBenchmark } from './api/client';
import { toBenchmark } from './api/benchmarkMapper';
import { toCatalog } from './api/catalogMapper';
import { mockCatalog } from './data/mockCatalog';
import { buildHistory } from './data/mockHistory';
import type { Benchmark, Catalog, RunRequest } from './domain/types';
import { useHashRoute } from './hooks/useHashRoute';
import { AdminScreen } from './screens/admin/AdminScreen';
import { AnalyticsScreen } from './screens/analytics/AnalyticsScreen';
import { ComposerScreen } from './screens/composer/ComposerScreen';
import { HistoryScreen } from './screens/history/HistoryScreen';

const EMPTY_CATALOG: Catalog = { providers: [], models: [], prices: [] };

export default function PrototypeApp() {
  const route = useHashRoute();
  const [catalog, setCatalog] = useState<Catalog>(mockCatalog);
  const [benchmarks, setBenchmarks] = useState<Benchmark[]>(() => buildHistory(mockCatalog));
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

  function renderScreen() {
    switch (route.screen) {
      case 'benchmark':
        return (
          <ComposerScreen
            catalog={liveCatalog}
            benchmark={activeBenchmark}
            isRunning={isRunning}
            runError={runError}
            onStart={startRun}
          />
        );
      case 'history':
        return <HistoryScreen benchmarks={benchmarks} selectedId={route.benchmarkId} />;
      case 'analytics':
        return <AnalyticsScreen catalog={catalog} benchmarks={benchmarks} />;
      case 'admin':
        return <AdminScreen catalog={catalog} setCatalog={setCatalog} />;
      case 'notFound':
        return (
          <NotFoundState
            title="Page not found"
            description="This screen does not exist in the prototype."
          />
        );
    }
  }

  return (
    <>
      <a
        href="#main"
        className="sr-only focus:not-sr-only focus:fixed focus:top-4 focus:left-4 focus:z-50 focus:rounded-md focus:bg-accent focus:px-3 focus:py-2 focus:text-sm focus:text-accent-ink"
      >
        Skip to content
      </a>
      <TopNav activeScreen={route.screen === 'notFound' ? null : route.screen} />
      <main id="main" tabIndex={-1} className="mx-auto w-full max-w-7xl px-4 py-8 focus:outline-none sm:px-6 sm:py-10">
        {renderScreen()}
      </main>
    </>
  );
}
