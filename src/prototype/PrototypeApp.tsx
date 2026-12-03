import { useCallback, useState } from 'react';
import { TopNav } from './components/TopNav';
import { NotFoundState } from './components/NotFoundState';
import { mockCatalog, REFERENCE_DAY } from './data/mockCatalog';
import { buildHistory } from './data/mockHistory';
import { startBenchmark } from './domain/startBenchmark';
import type { Benchmark, Catalog, RunRequest } from './domain/types';
import { useHashRoute } from './hooks/useHashRoute';
import { useLiveRun, type LiveRun } from './hooks/useLiveRun';
import { AdminScreen } from './screens/admin/AdminScreen';
import { AnalyticsScreen } from './screens/analytics/AnalyticsScreen';
import { ComposerScreen } from './screens/composer/ComposerScreen';
import { HistoryScreen } from './screens/history/HistoryScreen';

export default function PrototypeApp() {
  const route = useHashRoute();
  const [catalog, setCatalog] = useState<Catalog>(mockCatalog);
  const [benchmarks, setBenchmarks] = useState<Benchmark[]>(() => buildHistory(mockCatalog));
  const [activeBenchmarkId, setActiveBenchmarkId] = useState<string | null>(null);
  const [liveRun, setLiveRun] = useState<LiveRun | null>(null);

  useLiveRun(liveRun, setLiveRun, setBenchmarks);

  const activeBenchmark = benchmarks.find(benchmark => benchmark.id === activeBenchmarkId) ?? null;
  const activeConnection = liveRun && liveRun.benchmarkId === activeBenchmarkId ? liveRun.connection : null;

  const startRun = useCallback(
    (request: RunRequest) => {
      const startedAtMs = Date.now();
      const id = `bm-${startedAtMs.toString(36)}`;
      const started = startBenchmark({
        id,
        createdAt: new Date(startedAtMs).toISOString(),
        catalog,
        request,
        day: REFERENCE_DAY,
        random: Math.random,
      });
      if (started.plans.length === 0) return;

      setBenchmarks(previous => [started.benchmark, ...previous]);
      setActiveBenchmarkId(id);
      setLiveRun({
        benchmarkId: id,
        plans: started.plans,
        startedAtMs,
        dropStreamAtMs: started.dropStreamAtMs,
        connection: 'live',
      });
    },
    [catalog],
  );

  const reconnect = useCallback(() => {
    setLiveRun(current => (current ? { ...current, connection: 'live' } : current));
  }, []);

  function renderScreen() {
    switch (route.screen) {
      case 'benchmark':
        return (
          <ComposerScreen
            catalog={catalog}
            benchmark={activeBenchmark}
            connection={activeConnection}
            isRunning={liveRun !== null}
            onStart={startRun}
            onReconnect={reconnect}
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
