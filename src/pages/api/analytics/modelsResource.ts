import type { AnalyticsFiltersPrimitives } from '../../../contexts/arena/analytics/domain/AnalyticsFilters';
import type { AnalyticsOverallTotals } from '../../../contexts/arena/analytics/domain/AnalyticsCalculator';
import type { ModelAggregatePrimitives } from '../../../contexts/arena/analytics/domain/ModelAggregate';
import type { ModelAggregatesSearchResult } from '../../../contexts/arena/analytics/application/search/ModelAggregatesSearcher';

export interface AnalyticsModelsResource {
  filters: AnalyticsFiltersPrimitives;
  overall: AnalyticsOverallTotals;
  models: ModelAggregatePrimitives[];
}

export function toAnalyticsModelsResource(result: ModelAggregatesSearchResult): AnalyticsModelsResource {
  return {
    filters: result.filters,
    overall: result.overall,
    models: result.models.map((model) => model.toPrimitives()),
  };
}
