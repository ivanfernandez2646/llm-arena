import { useEffect, type Dispatch, type SetStateAction } from 'react';
import { benchmarkStatusFor, resultAt, type ModelPlan } from '../domain/runSimulation';
import type { Benchmark } from '../domain/types';

export interface LiveRun {
  benchmarkId: string;
  plans: ModelPlan[];
  startedAtMs: number;
  dropStreamAtMs: number | null;
  connection: 'live' | 'lost';
}

const TICK_MS = 100;

/**
 * Advances the active comparison from wall-clock time. Progress lives in app state, so it keeps
 * running while the user navigates, and a lost stream freezes the view until reconnected.
 */
export function useLiveRun(
  liveRun: LiveRun | null,
  setLiveRun: Dispatch<SetStateAction<LiveRun | null>>,
  setBenchmarks: Dispatch<SetStateAction<Benchmark[]>>,
) {
  useEffect(() => {
    if (!liveRun || liveRun.connection !== 'live') return;

    const { benchmarkId, plans, startedAtMs, dropStreamAtMs } = liveRun;

    function tick() {
      const elapsedMs = Date.now() - startedAtMs;

      if (dropStreamAtMs !== null && elapsedMs >= dropStreamAtMs) {
        setLiveRun(current =>
          current?.benchmarkId === benchmarkId ? { ...current, connection: 'lost', dropStreamAtMs: null } : current,
        );
        return;
      }

      const results = plans.map(plan => resultAt(plan, elapsedMs));
      const status = benchmarkStatusFor(results);
      setBenchmarks(previous =>
        previous.map(benchmark => (benchmark.id === benchmarkId ? { ...benchmark, status, results } : benchmark)),
      );

      if (status !== 'running') {
        setLiveRun(current => (current?.benchmarkId === benchmarkId ? null : current));
      }
    }

    tick();
    const intervalId = window.setInterval(tick, TICK_MS);
    return () => window.clearInterval(intervalId);
  }, [liveRun, setLiveRun, setBenchmarks]);
}
