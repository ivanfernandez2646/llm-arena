import type { Model } from '../../domain/Model';
import type { ModelRepository } from '../../domain/ModelRepository';

export interface SearchModelsQuery {
  providerId?: string;
  includeInactive: boolean;
}

export class ModelSearcher {
  constructor(private readonly repository: ModelRepository) {}

  async execute(query: SearchModelsQuery): Promise<Model[]> {
    return this.repository.search(query.providerId ?? null, query.includeInactive);
  }
}
