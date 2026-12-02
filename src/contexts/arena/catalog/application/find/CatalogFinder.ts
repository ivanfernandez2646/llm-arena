import type { ProviderRepository } from '../../domain/ProviderRepository';
import type { ModelRepository } from '../../domain/ModelRepository';

export interface CatalogItem {
  id: string;
  displayName: string;
  externalModelId: string;
  providerId: string;
  providerName: string;
  hasApplicablePrice: boolean;
}

// Public catalog read model: active models whose provider is active. A model is
// selectable only when both it and its provider are active (spec §5). Prices do not
// exist yet, so hasApplicablePrice is a constant false until slice 002.
export class CatalogFinder {
  constructor(
    private readonly providerRepository: ProviderRepository,
    private readonly modelRepository: ModelRepository,
  ) {}

  async execute(): Promise<CatalogItem[]> {
    const providers = await this.providerRepository.findActive();
    const items: CatalogItem[] = [];
    for (const provider of providers) {
      const models = await this.modelRepository.search(provider.toPrimitives().id, false);
      for (const model of models) {
        const primitives = model.toPrimitives();
        items.push({
          id: primitives.id,
          displayName: primitives.displayName,
          externalModelId: primitives.externalModelId,
          providerId: primitives.providerId,
          providerName: provider.toPrimitives().name,
          hasApplicablePrice: false,
        });
      }
    }
    return items;
  }
}
