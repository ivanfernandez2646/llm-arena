import { useId } from 'react';
import { MetricTile } from '../../components/MetricTile';
import { Panel } from '../../components/Panel';
import { StatusBadge } from '../../components/StatusBadge';
import { classNames } from '../../components/classNames';
import { Icon } from '../../components/Icon';
import { errorCategoryLabels, resultStatusVisuals } from '../../components/statusVisuals';
import {
  formatCount,
  formatMilliseconds,
  formatTokensPerSecond,
  formatUsd,
} from '../../domain/formatMetric';
import type { ModelResult, ResultStatus } from '../../domain/types';

const PENDING_STATUSES: ResultStatus[] = ['queued', 'running', 'streaming'];

interface ResultCardProps {
  result: ModelResult;
  showPriceSnapshot?: boolean;
}

export function ResultCard({ result, showPriceSnapshot = false }: ResultCardProps) {
  const headingId = useId();
  const { metrics, snapshot, status } = result;
  const isPending = PENDING_STATUSES.includes(status);

  return (
    <Panel as="article" interactive aria-labelledby={headingId} className="flex flex-col gap-3 p-4">
      <header className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <h3 id={headingId} className="truncate text-sm font-semibold">
            {snapshot.displayName}
          </h3>
          <p className="truncate font-mono text-xs text-ink-muted">
            {snapshot.providerName} · {snapshot.nativeId}
          </p>
        </div>
        <StatusBadge visual={resultStatusVisuals[status]} />
      </header>

      {isPending && (
        <div aria-hidden="true" className="relative h-0.5 overflow-hidden rounded-full bg-line">
          <span className="absolute inset-y-0 left-0 w-1/3 rounded-full bg-accent motion-safe:animate-shimmer" />
        </div>
      )}

      <ResponseRegion result={result} />

      {result.error && (
        <div className="flex items-start gap-2 rounded-lg border border-danger/30 bg-danger/5 p-3 text-sm">
          <Icon name="alert" className="mt-0.5 size-4 text-danger" />
          <div className="min-w-0">
            <p className="font-medium text-danger">{errorCategoryLabels[result.error.category]} error</p>
            <p className="text-ink-muted">{result.error.message}</p>
          </div>
        </div>
      )}

      <dl className="grid grid-cols-2 gap-2 sm:grid-cols-4">
        <MetricTile label="Cost" value={formatUsd(metrics.costUsd)} />
        <MetricTile label="TTFT" value={formatMilliseconds(metrics.ttftMs)} />
        <MetricTile label="Total time" value={formatMilliseconds(metrics.totalMs)} />
        <MetricTile label="Tokens/s" value={formatTokensPerSecond(metrics.genTokensPerSecond)} />
      </dl>

      <p className="font-mono text-xs text-ink-muted tabular-nums">
        in {formatCount(metrics.inputTokens)} · out {formatCount(metrics.outputTokens)} tokens
        {metrics.providerReportedCostUsd !== null && (
          <> · provider reported {formatUsd(metrics.providerReportedCostUsd)} (secondary)</>
        )}
      </p>

      {showPriceSnapshot && snapshot.priceLabel && (
        <p className="text-xs text-ink-muted">{snapshot.priceLabel}</p>
      )}
    </Panel>
  );
}

function ResponseRegion({ result }: { result: ModelResult }) {
  const isStreaming = result.status === 'streaming';

  return (
    <div
      role="region"
      tabIndex={0}
      aria-label={`${result.snapshot.displayName} response`}
      className={classNames(
        'max-h-72 min-h-24 overflow-y-auto rounded-lg border border-line bg-canvas/70 p-3 text-sm leading-relaxed break-words whitespace-pre-wrap',
        'focus-visible:outline-2 focus-visible:outline-accent',
      )}
    >
      {result.responseText ? (
        <>
          {result.responseText}
          {isStreaming && (
            <span aria-hidden="true" className="ml-0.5 inline-block h-4 w-1.5 translate-y-0.5 bg-streaming motion-safe:animate-pulse" />
          )}
        </>
      ) : (
        <EmptyResponseText status={result.status} />
      )}
    </div>
  );
}

function EmptyResponseText({ status }: { status: ResultStatus }) {
  const messages: Record<ResultStatus, string> = {
    queued: 'Queued, waiting for a start slot.',
    running: 'Waiting for the first token.',
    streaming: 'Waiting for the first token.',
    succeeded: 'Empty response (0 output tokens).',
    failed: 'No response. The request failed before any tokens arrived.',
    timed_out: 'No response. The request timed out before any tokens arrived.',
    interrupted: 'No response. The run was interrupted before this model could finish.',
  };
  return <span className="text-ink-muted">{messages[status]}</span>;
}
