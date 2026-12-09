import type { AnalyticsFilters } from '../../domain/AnalyticsFilters';
import { AnalyticsSample } from '../../domain/AnalyticsSample';
import type { AnalyticsSampleRepository } from '../../domain/AnalyticsSampleRepository';

export class AnalyticsSampleRepositoryMock implements AnalyticsSampleRepository {
  readonly searchCalls: AnalyticsFilters[] = [];
  private readonly stored = new Map<string, AnalyticsSample>();
  private searchResult: AnalyticsSample[] = [];

  storedSamples(): AnalyticsSample[] {
    return [...this.stored.values()];
  }

  willSearch(samples: AnalyticsSample[]): this {
    this.searchResult = samples;
    return this;
  }

  async upsert(sample: AnalyticsSample): Promise<void> {
    const primitives = sample.toPrimitives();
    const existing = this.stored.get(primitives.resultId);
    if (existing !== undefined && existing.toPrimitives().sourceRevision >= primitives.sourceRevision) {
      return;
    }
    this.stored.set(primitives.resultId, sample);
  }

  async upsertMany(samples: AnalyticsSample[]): Promise<void> {
    for (const sample of samples) {
      await this.upsert(sample);
    }
  }

  async search(filters: AnalyticsFilters): Promise<AnalyticsSample[]> {
    this.searchCalls.push(filters);
    return this.searchResult;
  }
}
