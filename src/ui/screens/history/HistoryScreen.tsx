import { Button, buttonClassName } from '../../components/Button';
import { ConnectionLostNotice } from '../../components/ConnectionLostNotice';
import { EmptyState } from '../../components/EmptyState';
import { Icon } from '../../components/Icon';
import { inputClassName } from '../../components/FormFields';
import { PageHeader } from '../../components/PageHeader';
import { Pagination } from '../../components/Pagination';
import { Panel } from '../../components/Panel';
import { StatusBadge } from '../../components/StatusBadge';
import { benchmarkStatusVisuals } from '../../components/statusVisuals';
import { formatUtcDateTime } from '../../domain/dates';
import type { Benchmark, BenchmarkSummary } from '../../domain/types';
import { ComparisonSummary } from '../composer/ComparisonSummary';
import { ResultCard } from '../composer/ResultCard';
import type { HistoryListState } from './historyListState';

export const STATUS_FILTER_OPTIONS: ReadonlyArray<{ value: string | null; label: string }> = [
  { value: null, label: 'All statuses' },
  { value: 'running', label: 'Running' },
  { value: 'succeeded', label: 'Succeeded' },
  { value: 'partial_failure', label: 'Partial' },
  { value: 'failed', label: 'Failed' },
  { value: 'interrupted', label: 'Interrupted' },
];

interface HistoryListScreenProps {
  summaries: BenchmarkSummary[];
  state: HistoryListState;
  totalPages: number;
  isLoading: boolean;
  hasError: boolean;
  onPageChange: (page: number) => void;
  onStatusChange: (status: string | null) => void;
  onRetry: () => void;
}

export function HistoryListScreen({
  summaries,
  state,
  totalPages,
  isLoading,
  hasError,
  onPageChange,
  onStatusChange,
  onRetry,
}: HistoryListScreenProps) {
  return (
    <div className="space-y-8">
      <PageHeader
        title="History"
        description="Every comparison you have run, newest first. Each run keeps the prices and labels captured when it ran."
      />

      <div className="flex items-center gap-3">
        <label htmlFor="history-status-filter" className="text-sm font-medium">
          Status
        </label>
        <select
          id="history-status-filter"
          value={state.status ?? ''}
          onChange={event => onStatusChange(event.target.value === '' ? null : event.target.value)}
          className={`${inputClassName} max-w-48`}
        >
          {STATUS_FILTER_OPTIONS.map(option => (
            <option key={option.label} value={option.value ?? ''}>
              {option.label}
            </option>
          ))}
        </select>
      </div>

      {hasError ? (
        <HistoryErrorState onRetry={onRetry} />
      ) : isLoading ? (
        <HistoryLoadingState />
      ) : summaries.length === 0 ? (
        <EmptyState title="No comparisons yet" description="Run a comparison in the composer and it will appear here." />
      ) : (
        <>
          <ul className="divide-y divide-line overflow-hidden rounded-xl border border-line bg-surface/80">
            {summaries.map(summary => (
              <li key={summary.id}>
                <HistoryRow summary={summary} />
              </li>
            ))}
          </ul>
          <Pagination page={state.page} totalPages={totalPages} onPageChange={onPageChange} />
        </>
      )}
    </div>
  );
}

function HistoryRow({ summary }: { summary: BenchmarkSummary }) {
  return (
    <a
      href={`/history/${summary.id}`}
      className="group grid gap-3 p-4 transition-colors hover:bg-raised/60 focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-accent sm:grid-cols-[minmax(0,1fr)_auto] sm:items-center"
    >
      <div className="min-w-0 space-y-1">
        <p className="truncate text-sm font-medium group-hover:text-accent">{summary.promptExcerpt}</p>
        <p className="font-mono text-xs text-ink-muted">
          {summary.id} · {formatUtcDateTime(summary.startedAt)} · {summary.modelCount} models
        </p>
      </div>
      <StatusBadge visual={benchmarkStatusVisuals[summary.status]} />
    </a>
  );
}

interface HistoryDetailScreenProps {
  benchmark: Benchmark;
  connection: 'lost' | null;
  onReconnect: () => void;
}

export function HistoryDetailScreen({ benchmark, connection, onReconnect }: HistoryDetailScreenProps) {
  return (
    <div className="space-y-8">
      <div className="space-y-4">
        <a href="/history" className={buttonClassName('ghost', 'sm')}>
          <Icon name="arrow-left" className="size-3.5" />
          All history
        </a>
        <PageHeader
          title={benchmark.id}
          description={formatUtcDateTime(benchmark.createdAt)}
          actions={<StatusBadge visual={benchmarkStatusVisuals[benchmark.status]} />}
        />
      </div>

      {connection === 'lost' && <ConnectionLostNotice onReconnect={onReconnect} />}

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

export function HistoryLoadingState() {
  return (
    <p role="status" className="text-sm text-ink-muted">
      Loading history…
    </p>
  );
}

export function HistoryErrorState({ onRetry }: { onRetry: () => void }) {
  return (
    <div role="alert" className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-danger/40 bg-danger/10 p-3 text-sm">
      <p className="text-danger">The history could not be loaded.</p>
      <Button variant="secondary" size="sm" onClick={onRetry}>
        Retry
      </Button>
    </div>
  );
}
