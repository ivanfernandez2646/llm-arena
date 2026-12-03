import { Panel } from '../../components/Panel';
import { formatMilliseconds, formatTokensPerSecond, formatUsd } from '../../domain/formatMetric';
import { isNumber, sum } from '../../domain/statistics';
import type { Benchmark, ModelResult } from '../../domain/types';

interface Ranked {
  result: ModelResult;
  value: number;
}

function bestBy(
  results: ModelResult[],
  pick: (result: ModelResult) => number | null,
  direction: 'min' | 'max',
): Ranked | null {
  let best: Ranked | null = null;
  for (const result of results) {
    const value = pick(result);
    if (value === null) continue;
    if (best === null || (direction === 'min' ? value < best.value : value > best.value)) {
      best = { result, value };
    }
  }
  return best;
}

export function ComparisonSummary({ benchmark }: { benchmark: Benchmark }) {
  const { results } = benchmark;
  const succeeded = results.filter(result => result.status === 'succeeded');
  const knownCosts = results.map(result => result.metrics.costUsd).filter(isNumber);
  const totalCost = knownCosts.length > 0 ? sum(knownCosts) : null;
  const fastestTtft = bestBy(results, result => result.metrics.ttftMs, 'min');
  const fastestTotal = bestBy(succeeded, result => result.metrics.totalMs, 'min');
  const bestThroughput = bestBy(succeeded, result => result.metrics.genTokensPerSecond, 'max');
  const race = succeeded
    .filter(result => result.metrics.totalMs !== null)
    .sort((a, b) => (a.metrics.totalMs ?? 0) - (b.metrics.totalMs ?? 0));
  const slowestMs = Math.max(1, ...race.map(result => result.metrics.totalMs ?? 0));

  return (
    <section aria-labelledby="comparison-summary-heading" className="space-y-3">
      <h2 id="comparison-summary-heading" className="text-sm font-semibold">
        Comparison summary
      </h2>

      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        <HeroMetric
          label="Total cost"
          value={formatUsd(totalCost)}
          detail={`${knownCosts.length} of ${results.length} costs known`}
        />
        <HeroMetric
          label="Fastest TTFT"
          value={formatMilliseconds(fastestTtft?.value ?? null)}
          detail={fastestTtft ? fastestTtft.result.snapshot.displayName : 'No measured first token'}
        />
        <HeroMetric
          label="Fastest total"
          value={formatMilliseconds(fastestTotal?.value ?? null)}
          detail={fastestTotal ? fastestTotal.result.snapshot.displayName : 'No successful result'}
        />
        <HeroMetric
          label="Best gen tokens/s"
          value={formatTokensPerSecond(bestThroughput?.value ?? null)}
          detail={bestThroughput ? bestThroughput.result.snapshot.displayName : 'No successful result'}
        />
      </div>

      <Panel className="space-y-3 p-4">
        <h3 className="text-sm font-semibold">Total time race</h3>
        {race.length === 0 ? (
          <p className="text-sm text-ink-muted">No successful results to race.</p>
        ) : (
          <ol className="space-y-2">
            {race.map(result => {
              const widthPercent = ((result.metrics.totalMs ?? 0) / slowestMs) * 100;
              return (
                <li
                  key={result.id}
                  className="grid grid-cols-[minmax(0,9rem)_minmax(0,1fr)_auto] items-center gap-3 text-sm"
                >
                  <span className="truncate">{result.snapshot.displayName}</span>
                  <span aria-hidden="true" className="h-2 overflow-hidden rounded-full bg-line">
                    <span className="block h-full rounded-full bg-accent" style={{ width: `${widthPercent}%` }} />
                  </span>
                  <span className="font-mono text-xs tabular-nums">{formatMilliseconds(result.metrics.totalMs)}</span>
                </li>
              );
            })}
          </ol>
        )}
      </Panel>
    </section>
  );
}

function HeroMetric({ label, value, detail }: { label: string; value: string; detail: string }) {
  return (
    <div className="min-w-0 space-y-1 rounded-xl border border-line bg-surface/80 p-4">
      <p className="micro-label">{label}</p>
      <p className="truncate font-mono text-2xl font-semibold tracking-tight tabular-nums">{value}</p>
      <p className="truncate text-xs text-ink-muted">{detail}</p>
    </div>
  );
}
