import type { PriceVersion } from '../../domain/PriceVersion';
import type { PriceVersionRepository } from '../../domain/PriceVersionRepository';

export interface ApplicablePriceQuery {
  modelId: string;
  at: string;
}

export class ApplicablePriceFinder {
  constructor(private readonly repository: PriceVersionRepository) {}

  async execute(query: ApplicablePriceQuery): Promise<PriceVersion | null> {
    return this.repository.findApplicable(query.modelId, query.at);
  }
}
