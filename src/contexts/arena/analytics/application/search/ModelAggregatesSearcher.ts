import { AnalyticsCalculator } from '../../domain/AnalyticsCalculator';
import type { AnalyticsOverallTotals } from '../../domain/AnalyticsCalculator';
import { AnalyticsFilters } from '../../domain/AnalyticsFilters';
import type { AnalyticsFiltersPrimitives } from '../../domain/AnalyticsFilters';
import type { ModelAggregate } from '../../domain/ModelAggregate';
import type { AnalyticsSampleRepository } from '../../domain/AnalyticsSampleRepository';

export interface ModelAggregatesQuery {
  from?: string | null;
  to?: string | null;
  providerId?: string | null;
  modelId?: string | null;
}

export interface ModelAggregatesSearchResult {
  filters: AnalyticsFiltersPrimitives;
  overall: AnalyticsOverallTotals;
  models: ModelAggregate[];
}

export class ModelAggregatesSearcher {
  constructor(private readonly repository: AnalyticsSampleRepository) {}

  async execute(query: ModelAggregatesQuery): Promise<ModelAggregatesSearchResult> {
    const filters = AnalyticsFilters.create({
      from: query.from ?? null,
      to: query.to ?? null,
      providerId: query.providerId ?? null,
      modelId: query.modelId ?? null,
    });
    const samples = await this.repository.search(filters);
    const calculation = AnalyticsCalculator.calculate(samples);
    return {
      filters: filters.toPrimitives(),
      overall: calculation.overall,
      models: calculation.models,
    };
  }
}
