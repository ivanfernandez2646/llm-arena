import { PENDING_VALUE } from '../domain/formatMetric';
import { classNames } from './classNames';

export function MetricTile({ label, value }: { label: string; value: string }) {
  const isPending = value === PENDING_VALUE;
  return (
    <div className="min-w-0 rounded-lg border border-line/70 bg-canvas/50 px-2.5 py-2">
      <dt className="micro-label truncate">{label}</dt>
      <dd
        className={classNames(
          'mt-0.5 truncate font-mono text-sm tabular-nums',
          isPending ? 'text-ink-muted' : 'text-ink',
        )}
      >
        {value}
      </dd>
    </div>
  );
}
