import { useState } from 'react';
import useSWR from 'swr';
import { fetchAnalyticsModels } from '../../api/client';
import { AnalyticsScreen } from './AnalyticsScreen';
import {
  EMPTY_FILTER_STATE,
  analyticsQuery,
  applyDayChange,
  applyModelChange,
  applyProviderChange,
  clearDateRange,
  modelOptions,
  providerOptions,
  type AnalyticsFilterState,
} from './analyticsFilterState';

export default function AnalyticsApp() {
  const [state, setState] = useState<AnalyticsFilterState>(EMPTY_FILTER_STATE);

  const optionsFetch = useSWR('analytics-options', () => fetchAnalyticsModels());
  const query = analyticsQuery(state);
  const resultsFetch = useSWR(
    query === null ? null : ['analytics-models', query.from, query.to, query.providerId, query.modelId],
    () => fetchAnalyticsModels(query as { from: string | null; to: string | null; providerId: string | null; modelId: string | null }),
  );

  const optionModels = optionsFetch.data?.models ?? [];
  const results = resultsFetch.data;

  return (
    <AnalyticsScreen
      models={results?.models ?? []}
      overall={results?.overall ?? { attempts: 0, results: 0 }}
      providerOptions={providerOptions(optionModels)}
      modelOptions={modelOptions(optionModels, state.providerId, state.modelId)}
      filter={state}
      isLoading={optionsFetch.isLoading || resultsFetch.isLoading}
      hasError={
        (optionsFetch.error !== undefined && optionsFetch.data === undefined) ||
        (resultsFetch.error !== undefined && resultsFetch.data === undefined)
      }
      onProviderChange={providerId => setState(current => applyProviderChange(current, providerId))}
      onModelChange={modelId => setState(current => applyModelChange(current, modelId))}
      onFromChange={fromDay => setState(current => applyDayChange(current, { fromDay }))}
      onToChange={toDay => setState(current => applyDayChange(current, { toDay }))}
      onClearDateRange={() => setState(current => clearDateRange(current))}
      onRetry={() => {
        void resultsFetch.mutate();
        void optionsFetch.mutate();
      }}
    />
  );
}
