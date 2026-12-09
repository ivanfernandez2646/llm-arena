import type { AnalyticsModelAggregateResource, AnalyticsModelsResource } from '../../api/client';
import { Button } from '../../components/Button';
import { EmptyState } from '../../components/EmptyState';
import { Field, inputClassName } from '../../components/FormFields';
import { MetricTile } from '../../components/MetricTile';
import { PageHeader } from '../../components/PageHeader';
import { Panel } from '../../components/Panel';
import {
  formatCount,
  formatMilliseconds,
  formatPercent,
  formatTokensPerSecond,
  formatUsdFromDecimal,
  PENDING_VALUE,
} from '../../domain/formatMetric';
import type { AnalyticsFilterState, FilterOption } from './analyticsFilterState';
import { isDayRangeValid } from './analyticsFilterState';

const DATE_RANGE_ERROR = 'The end date must be on or after the start date.';

type ModelAggregate = AnalyticsModelAggregateResource;
type PerformanceSummaryResource = NonNullable<ModelAggregate['performance']>['ttft'];

interface PerformanceCellProps {
  summary: PerformanceSummaryResource | null;
  format: (value: number | null) => string;
}

interface AnalyticsScreenProps {
  models: ModelAggregate[];
  overall: AnalyticsModelsResource['overall'];
  providerOptions: FilterOption[];
  modelOptions: FilterOption[];
  filter: AnalyticsFilterState;
  isLoading: boolean;
  hasError: boolean;
  onProviderChange: (providerId: string) => void;
  onModelChange: (modelId: string) => void;
  onFromChange: (day: string) => void;
  onToChange: (day: string) => void;
  onClearDateRange: () => void;
  onRetry: () => void;
}

export function AnalyticsScreen({
  models,
  overall,
  providerOptions,
  modelOptions,
  filter,
  isLoading,
  hasError,
  onProviderChange,
  onModelChange,
  onFromChange,
  onToChange,
  onClearDateRange,
  onRetry,
}: AnalyticsScreenProps) {
  const isRangeValid = isDayRangeValid(filter);
  const successes = models.reduce((total, model) => total + model.reliability.successes, 0);
  const knownCostModels = models.reduce((total, model) => total + (model.cost.knownCount > 0 ? 1 : 0), 0);
  const overallSuccessRate = overall.attempts > 0 ? successes / overall.attempts : null;

  return (
    <div className="space-y-8">
      <PageHeader
        title="Analytics"
        description="Reliability, latency, token usage and estimated cost per model. Only finished attempts are counted."
      />

      <Panel as="section" aria-labelledby="analytics-filters-heading" className="p-5">
        <h2 id="analytics-filters-heading" className="sr-only">
          Filters
        </h2>
        <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
          <Field id="analytics-from" label="From">
            {({ describedBy }) => (
              <input
                id="analytics-from"
                type="date"
                value={filter.fromDay}
                onChange={event => onFromChange(event.target.value)}
                aria-describedby={describedBy}
                className={inputClassName}
              />
            )}
          </Field>
          <Field id="analytics-to" label="To" error={isRangeValid ? undefined : DATE_RANGE_ERROR}>
            {({ describedBy, invalid }) => (
              <input
                id="analytics-to"
                type="date"
                value={filter.toDay}
                onChange={event => onToChange(event.target.value)}
                aria-describedby={describedBy}
                aria-invalid={invalid || undefined}
                className={inputClassName}
              />
            )}
          </Field>
          <Field id="analytics-provider" label="Provider">
            {({ describedBy }) => (
              <select
                id="analytics-provider"
                value={filter.providerId}
                onChange={event => onProviderChange(event.target.value)}
                aria-describedby={describedBy}
                className={inputClassName}
              >
                <option value="">All providers</option>
                {providerOptions.map(option => (
                  <option key={option.id} value={option.id}>
                    {option.label}
                  </option>
                ))}
              </select>
            )}
          </Field>
          <Field id="analytics-model" label="Model">
            {({ describedBy }) => (
              <select
                id="analytics-model"
                value={filter.modelId}
                onChange={event => onModelChange(event.target.value)}
                aria-describedby={describedBy}
                className={inputClassName}
              >
                <option value="">All models</option>
                {modelOptions.map(option => (
                  <option key={option.id} value={option.id}>
                    {option.label}
                  </option>
                ))}
              </select>
            )}
          </Field>
        </div>
      </Panel>

      {!isRangeValid ? (
        <EmptyState
          icon="queued"
          title="Invalid date range"
          description="The start date must be on or before the end date. Adjust the two dates or clear the range to see every attempt."
        >
          <Button onClick={onClearDateRange}>Clear the date range</Button>
        </EmptyState>
      ) : hasError ? (
        <EmptyState
          icon="alert"
          title="Analytics could not be loaded"
          description="The server did not answer the aggregates request. Nothing was lost; try again in a moment."
        >
          <Button onClick={onRetry}>Try again</Button>
        </EmptyState>
      ) : isLoading && models.length === 0 ? (
        <Panel className="overflow-x-auto">
          <table className="w-full min-w-[64rem] border-collapse text-sm" aria-busy="true">
            <AggregateTableHeader />
            <tbody>
              <tr>
                <td colSpan={COLUMN_COUNT} className="px-4 py-10 text-center text-ink-muted">
                  Loading aggregates…
                </td>
              </tr>
            </tbody>
          </table>
        </Panel>
      ) : models.length === 0 ? (
        <EmptyState
          title="No attempts match these filters"
          description="Analytics only counts finished attempts. Widen the date range or clear the provider and model filters to see more."
        >
          <Button onClick={onClearDateRange}>Clear the date range</Button>
        </EmptyState>
      ) : (
        <>
          {successes === 0 && (
            <Panel as="section" role="status" className="p-4 text-sm">
              <p className="font-medium">No successful results in this range</p>
              <p className="mt-1 text-ink-muted text-pretty">
                Every attempt failed, timed out or was interrupted, so latency and throughput figures are unavailable.
                Reliability stays visible below; widen the date range to find successful runs.
              </p>
            </Panel>
          )}
          {knownCostModels === 0 && (
            <Panel as="section" role="status" className="p-4 text-sm">
              <p className="font-medium">No known estimated cost</p>
              <p className="mt-1 text-ink-muted text-pretty">
                None of these attempts had an applicable price or reported usage when they ran, so no cost is shown
                instead of zero. Prices are not backfilled; add a price version in the admin console for future runs.
              </p>
              <a href="/admin" className="mt-2 inline-block text-sm underline underline-offset-2">
                Open the admin console
              </a>
            </Panel>
          )}

          <dl className="grid gap-3 sm:grid-cols-3">
            <MetricTile label="Attempts" value={formatCount(overall.attempts)} />
            <MetricTile label="Success rate" value={formatPercent(overallSuccessRate)} />
            <MetricTile label="Models" value={formatCount(models.length)} />
          </dl>

          <Panel className="overflow-x-auto">
            <table className="w-full min-w-[64rem] border-collapse text-sm">
              <AggregateTableHeader />
              <tbody className="divide-y divide-line">
                {models.map(model => (
                  <ModelRow key={model.modelId} model={model} />
                ))}
              </tbody>
            </table>
          </Panel>

          <p className="text-xs text-ink-muted text-pretty">
            Missing measurements are excluded from their aggregate and shown as {PENDING_VALUE}, never as zero. Each
            figure carries its sample count; percentiles and means on few observations are descriptive, not
            statistically robust. Costs use the price snapshot captured when each attempt ran.
          </p>
        </>
      )}
    </div>
  );
}

const COLUMN_COUNT = 16;

function AggregateTableHeader() {
  return (
    <thead>
      <tr className="border-b border-line text-left">
        <th scope="colgroup" colSpan={8} className="micro-label px-4 pt-3 font-medium">Reliability</th>
        <th scope="colgroup" colSpan={3} className="micro-label px-4 pt-3 font-medium">Performance · successful results</th>
        <th scope="colgroup" colSpan={2} className="micro-label px-4 pt-3 font-medium">Token usage</th>
        <th scope="colgroup" colSpan={3} className="micro-label px-4 pt-3 font-medium">Estimated cost</th>
      </tr>
      <tr className="border-b border-line text-left">
        <th scope="col" className="micro-label px-4 py-2 font-medium">Model</th>
        <th scope="col" className="micro-label px-3 py-2 text-right font-medium">Attempts</th>
        <th scope="col" className="micro-label px-3 py-2 text-right font-medium">Successes</th>
        <th scope="col" className="micro-label px-3 py-2 text-right font-medium">Failures</th>
        <th scope="col" className="micro-label px-3 py-2 text-right font-medium">Success rate</th>
        <th scope="col" className="micro-label px-3 py-2 text-right font-medium">Error rate</th>
        <th scope="col" className="micro-label px-3 py-2 text-right font-medium">Timeouts</th>
        <th scope="col" className="micro-label px-3 py-2 text-right font-medium">Rate limits</th>
        <th scope="col" className="micro-label px-3 py-2 text-right font-medium">TTFT (ms)</th>
        <th scope="col" className="micro-label px-3 py-2 text-right font-medium">Total time</th>
        <th scope="col" className="micro-label px-3 py-2 text-right font-medium">Tokens/s</th>
        <th scope="col" className="micro-label px-3 py-2 text-right font-medium">Input tokens</th>
        <th scope="col" className="micro-label px-3 py-2 text-right font-medium">Output tokens</th>
        <th scope="col" className="micro-label px-3 py-2 text-right font-medium">Known cost</th>
        <th scope="col" className="micro-label px-3 py-2 text-right font-medium">Mean cost per success</th>
        <th scope="col" className="micro-label px-3 py-2 text-right font-medium">Unavailable cost</th>
      </tr>
    </thead>
  );
}

function ModelRow({ model }: { model: ModelAggregate }) {
  const reliability = model.reliability;
  const performance = model.performance;
  return (
    <tr className="align-top">
      <th scope="row" className="px-4 py-3 text-left font-normal">
        <span className="block font-medium">{model.modelDisplayName}</span>
        <span className="block text-xs text-ink-muted">{model.providerName}</span>
      </th>
      <NumCell value={formatCount(reliability.attempts)} />
      <NumCell value={formatCount(reliability.successes)} />
      <NumCell value={formatCount(reliability.failures)} />
      <NumCell value={formatPercent(reliability.successRate)} />
      <NumCell value={formatPercent(reliability.errorRate)} />
      <NumCell value={formatCount(reliability.timeoutCount)} />
      <NumCell value={formatCount(reliability.rateLimitCount)} />
      <PerformanceCell summary={performance === null ? null : performance.ttft} format={formatMilliseconds} />
      <PerformanceCell summary={performance === null ? null : performance.totalTime} format={formatMilliseconds} />
      <PerformanceCell summary={performance === null ? null : performance.generationTps} format={formatTokensPerSecond} />
      <UsageCell dimension={model.usage.inputTokens} format={formatCount} unit="tokens" />
      <UsageCell dimension={model.usage.outputTokens} format={formatCount} unit="tokens" />
      <td className="px-3 py-3 text-right font-mono tabular-nums">
        {formatUsdFromDecimal(model.cost.total)}
        <span className="block text-xs font-sans text-ink-muted">
          {formatCount(model.cost.knownCount)} of {formatCount(reliability.attempts)} known
        </span>
      </td>
      <td className="px-3 py-3 text-right font-mono tabular-nums">
        {formatUsdFromDecimal(model.cost.meanPerSuccessfulResult)}
        <span className="block text-xs font-sans text-ink-muted">
          {formatCount(model.cost.successfulKnownCount)} successful with cost
        </span>
      </td>
      <NumCell value={formatCount(model.cost.unavailableCount)} />
    </tr>
  );
}

function NumCell({ value }: { value: string }) {
  return <td className="px-3 py-3 text-right font-mono tabular-nums">{value}</td>;
}

function PerformanceCell({ summary, format }: PerformanceCellProps) {
  if (summary === null) {
    return (
      <td className="px-3 py-3 text-right font-mono tabular-nums">
        {PENDING_VALUE}
        <span className="block text-xs font-sans text-ink-muted">no successful results</span>
      </td>
    );
  }
  return (
    <td className="px-3 py-3 text-right font-mono tabular-nums">
      {format(summary.mean)}
      <span className="block text-xs font-sans text-ink-muted">p50 {format(summary.p50)}</span>
      <span className="block text-xs font-sans text-ink-muted">
        p95 {format(summary.p95)} · {formatCount(summary.knownCount)} of{' '}
        {formatCount(summary.knownCount + summary.missingCount)} known
      </span>
    </td>
  );
}

function UsageCell({
  dimension,
  format,
  unit,
}: {
  dimension: ModelAggregate['usage']['inputTokens'];
  format: (value: number | null) => string;
  unit: string;
}) {
  return (
    <td className="px-3 py-3 text-right font-mono tabular-nums">
      {format(dimension.total)}
      <span className="block text-xs font-sans text-ink-muted">
        {dimension.missingCount === 0 ? 'none missing' : `${formatCount(dimension.missingCount)} missing`} {unit}
      </span>
    </td>
  );
}
