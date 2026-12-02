import type { PriceVersion } from '../../domain/PriceVersion';
import type { PriceVersionRepository } from '../../domain/PriceVersionRepository';

export interface ListPriceVersionsQuery {
  modelId: string;
}

export class PriceVersionsFinder {
  constructor(private readonly repository: PriceVersionRepository) {}

  async execute(query: ListPriceVersionsQuery): Promise<PriceVersion[]> {
    return this.repository.searchByModel(query.modelId);
  }
}
