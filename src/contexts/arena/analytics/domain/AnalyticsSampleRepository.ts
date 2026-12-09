import type { AnalyticsFilters } from './AnalyticsFilters';
import type { AnalyticsSample } from './AnalyticsSample';

export interface AnalyticsSampleRepository {
  upsert(sample: AnalyticsSample): Promise<void>;
  upsertMany(samples: AnalyticsSample[]): Promise<void>;
  search(filters: AnalyticsFilters): Promise<AnalyticsSample[]>;
}
