import { useMemo, useState } from 'react';
import { EmptyState } from '../../components/EmptyState';
import { Field, inputClassName } from '../../components/FormFields';
import { MetricTile } from '../../components/MetricTile';
import { PageHeader } from '../../components/PageHeader';
import { Panel } from '../../components/Panel';
import {
  aggregateByModel,
  filterAttempts,
  flattenAttempts,
  isDateRangeValid,
  type AnalyticsFilter,
  type ModelAggregate,
} from '../../domain/analyticsAggregates';
import {
  formatCount,
  formatMilliseconds,
  formatPercent,
  formatTokensPerSecond,
  formatUsd,
} from '../../domain/formatMetric';
import { sum } from '../../domain/statistics';
import type { Benchmark, Catalog } from '../../domain/types';

const EMPTY_FILTER: AnalyticsFilter = { fromDay: '', toDay: '', providerId: '', modelId: '' };
const DATE_RANGE_ERROR = 'End date must be on or after the start date.';

interface AnalyticsScreenProps {
  catalog: Catalog;
  benchmarks: Benchmark[];
}

export function AnalyticsScreen({ catalog, benchmarks }: AnalyticsScreenProps) {
  const [filter, setFilter] = useState<AnalyticsFilter>(EMPTY_FILTER);
  const isRangeValid = isDateRangeValid(filter);

  const aggregates = useMemo(
    () => aggregateByModel(filterAttempts(flattenAttempts(benchmarks), filter)),
    [benchmarks, filter],
  );
  const attemptCount = sum(aggregates.map(aggregate => aggregate.attempts));
  const succeededCount = sum(aggregates.map(aggregate => aggregate.succeeded));
  const overallSuccessRate = attemptCount > 0 ? succeededCount / attemptCount : null;

  function updateFilter(patch: Partial<AnalyticsFilter>) {
    setFilter(current => ({ ...current, ...patch }));
  }

  return (
    <div className="space-y-8">
      <PageHeader
        title="Analytics"
        description="Reliability, latency, token usage and cost per model. Only finished attempts are counted."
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
                onChange={event => updateFilter({ fromDay: event.target.value })}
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
                onChange={event => updateFilter({ toDay: event.target.value })}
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
                onChange={event => updateFilter({ providerId: event.target.value })}
                aria-describedby={describedBy}
                className={inputClassName}
              >
                <option value="">All providers</option>
                {catalog.providers.map(provider => (
                  <option key={provider.id} value={provider.id}>
                    {provider.name}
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
                onChange={event => updateFilter({ modelId: event.target.value })}
                aria-describedby={describedBy}
                className={inputClassName}
              >
                <option value="">All models</option>
                {catalog.models.map(model => (
                  <option key={model.id} value={model.id}>
                    {model.displayName}
                  </option>
                ))}
              </select>
            )}
          </Field>
        </div>
      </Panel>

      <dl className="grid gap-3 sm:grid-cols-3">
        <MetricTile label="Attempts" value={formatCount(attemptCount)} />
        <MetricTile label="Success rate" value={formatPercent(overallSuccessRate)} />
        <MetricTile label="Models" value={formatCount(aggregates.length)} />
      </dl>

      {aggregates.length === 0 ? (
        <EmptyState
          title="No attempts match these filters"
          description="Widen the date range or clear the provider and model filters."
        />
      ) : (
        <Panel className="overflow-x-auto">
          <table className="w-full min-w-[56rem] border-collapse text-sm">
            <caption className="sr-only">Per-model analytics for the selected filters</caption>
            <thead>
              <tr className="border-b border-line text-left">
                <th scope="col" className="micro-label px-4 py-3 font-medium">Model</th>
                <th scope="col" className="micro-label px-4 py-3 text-right font-medium">Attempts</th>
                <th scope="col" className="micro-label px-4 py-3 text-right font-medium">Success</th>
                <th scope="col" className="micro-label px-4 py-3 text-right font-medium">Timeout</th>
                <th scope="col" className="micro-label px-4 py-3 text-right font-medium">Rate limit</th>
                <th scope="col" className="micro-label px-4 py-3 text-right font-medium">TTFT p50</th>
                <th scope="col" className="micro-label px-4 py-3 text-right font-medium">Total p95</th>
                <th scope="col" className="micro-label px-4 py-3 text-right font-medium">Tokens/s avg</th>
                <th scope="col" className="micro-label px-4 py-3 text-right font-medium">Known cost</th>
                <th scope="col" className="micro-label px-4 py-3 text-right font-medium">Cost per success</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-line">
              {aggregates.map(aggregate => (
                <ModelRow key={aggregate.modelId} aggregate={aggregate} />
              ))}
            </tbody>
          </table>
        </Panel>
      )}

      <p className="text-xs text-ink-muted text-pretty">
        Percentiles and averages skip missing values. Attempts that fail before the first token have no TTFT, so they
        are excluded from latency figures.
      </p>
    </div>
  );
}

function ModelRow({ aggregate }: { aggregate: ModelAggregate }) {
  return (
    <tr className="align-top">
      <th scope="row" className="px-4 py-3 text-left font-normal">
        <span className="block font-medium">{aggregate.modelLabel}</span>
        <span className="block text-xs text-ink-muted">{aggregate.providerName}</span>
      </th>
      <td className="px-4 py-3 text-right font-mono tabular-nums">{aggregate.attempts}</td>
      <td className="px-4 py-3 text-right font-mono tabular-nums">{formatPercent(aggregate.successRate)}</td>
      <td className="px-4 py-3 text-right font-mono tabular-nums">{formatPercent(aggregate.timeoutRate)}</td>
      <td className="px-4 py-3 text-right font-mono tabular-nums">{formatPercent(aggregate.rateLimitRate)}</td>
      <td className="px-4 py-3 text-right font-mono tabular-nums">{formatMilliseconds(aggregate.ttft.p50)}</td>
      <td className="px-4 py-3 text-right font-mono tabular-nums">{formatMilliseconds(aggregate.totalTime.p95)}</td>
      <td className="px-4 py-3 text-right font-mono tabular-nums">
        {formatTokensPerSecond(aggregate.tokensPerSecond.mean)}
      </td>
      <td className="px-4 py-3 text-right font-mono tabular-nums">
        {formatUsd(aggregate.knownCost.total)}
        <span className="block text-xs text-ink-muted">
          {aggregate.knownCost.sampleCount} of {aggregate.attempts} known
        </span>
      </td>
      <td className="px-4 py-3 text-right font-mono tabular-nums">
        {formatUsd(aggregate.meanCostPerSuccess.value)}
      </td>
    </tr>
  );
}
