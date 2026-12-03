import { buttonClassName } from '../../components/Button';
import { EmptyState } from '../../components/EmptyState';
import { Icon } from '../../components/Icon';
import { NotFoundState } from '../../components/NotFoundState';
import { PageHeader } from '../../components/PageHeader';
import { Panel } from '../../components/Panel';
import { StatusBadge } from '../../components/StatusBadge';
import { benchmarkStatusVisuals } from '../../components/statusVisuals';
import { formatUtcDateTime } from '../../domain/dates';
import { screenHref } from '../../domain/route';
import type { Benchmark } from '../../domain/types';
import { ComparisonSummary } from '../composer/ComparisonSummary';
import { ResultCard } from '../composer/ResultCard';

interface HistoryScreenProps {
  benchmarks: Benchmark[];
  selectedId: string | null;
}

export function HistoryScreen({ benchmarks, selectedId }: HistoryScreenProps) {
  if (selectedId !== null) {
    const benchmark = benchmarks.find(candidate => candidate.id === selectedId);
    return benchmark ? (
      <BenchmarkDetail benchmark={benchmark} />
    ) : (
      <NotFoundState
        title="Benchmark not found"
        description={`No benchmark with the id ${selectedId} is in this prototype's history.`}
      />
    );
  }

  return (
    <div className="space-y-8">
      <PageHeader
        title="History"
        description="Every comparison you have run, newest first. Each run keeps the prices and labels captured when it ran."
      />

      {benchmarks.length === 0 ? (
        <EmptyState title="No comparisons yet" description="Run a comparison in the composer and it will appear here." />
      ) : (
        <ul className="divide-y divide-line overflow-hidden rounded-xl border border-line bg-surface/80">
          {benchmarks.map(benchmark => (
            <li key={benchmark.id}>
              <HistoryRow benchmark={benchmark} />
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

function HistoryRow({ benchmark }: { benchmark: Benchmark }) {
  return (
    <a
      href={`#/history/${benchmark.id}`}
      className="group grid gap-3 p-4 transition-colors hover:bg-raised/60 focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-accent sm:grid-cols-[minmax(0,1fr)_auto] sm:items-center"
    >
      <div className="min-w-0 space-y-1">
        <p className="truncate text-sm font-medium group-hover:text-accent">{benchmark.prompt}</p>
        <p className="font-mono text-xs text-ink-muted">
          {benchmark.id} · {formatUtcDateTime(benchmark.createdAt)} · {benchmark.results.length} models
        </p>
      </div>
      <StatusBadge visual={benchmarkStatusVisuals[benchmark.status]} />
    </a>
  );
}

function BenchmarkDetail({ benchmark }: { benchmark: Benchmark }) {
  return (
    <div className="space-y-8">
      <div className="space-y-4">
        <a href={screenHref('history')} className={buttonClassName('ghost', 'sm')}>
          <Icon name="arrow-left" className="size-3.5" />
          All history
        </a>
        <PageHeader
          title={benchmark.id}
          description={formatUtcDateTime(benchmark.createdAt)}
          actions={<StatusBadge visual={benchmarkStatusVisuals[benchmark.status]} />}
        />
      </div>

      <Panel as="section" aria-labelledby="run-settings-heading" className="space-y-3 p-5">
        <h2 id="run-settings-heading" className="text-sm font-semibold">
          Run settings
        </h2>
        <p className="text-sm leading-relaxed whitespace-pre-wrap">{benchmark.prompt}</p>
        <p className="font-mono text-xs text-ink-muted">
          timeout {benchmark.settings.timeoutSeconds}s · max output {benchmark.settings.maxOutputTokens} tokens
        </p>
      </Panel>

      <ComparisonSummary benchmark={benchmark} />

      <section aria-labelledby="run-results-heading" className="space-y-3">
        <h2 id="run-results-heading" className="text-sm font-semibold">
          Results
        </h2>
        <div className="grid gap-3 md:grid-cols-2">
          {benchmark.results.map(result => (
            <ResultCard key={result.id} result={result} showPriceSnapshot />
          ))}
        </div>
      </section>
    </div>
  );
}
