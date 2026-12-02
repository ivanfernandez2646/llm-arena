import type { ProviderRepository } from '../../domain/ProviderRepository';
import type { ModelRepository } from '../../domain/ModelRepository';
import type { ApplicablePriceFinder } from '../../../pricing/application/find/ApplicablePriceFinder';
import type { Clock } from '../../../shared/domain/Clock';

export interface CatalogItem {
  id: string;
  displayName: string;
  externalModelId: string;
  providerId: string;
  providerName: string;
  hasApplicablePrice: boolean;
}

export class CatalogFinder {
  constructor(
    private readonly providerRepository: ProviderRepository,
    private readonly modelRepository: ModelRepository,
    private readonly applicablePriceFinder: ApplicablePriceFinder,
    private readonly clock: Clock,
  ) {}

  async execute(): Promise<CatalogItem[]> {
    const providers = await this.providerRepository.findActive();
    const at = this.clock.nowIso();
    const items: CatalogItem[] = [];
    for (const provider of providers) {
      const providerId = provider.toPrimitives().id;
      const models = await this.modelRepository.search(providerId, false);
      for (const model of models) {
        const primitives = model.toPrimitives();
        const applicablePrice = await this.applicablePriceFinder.execute({
          modelId: primitives.id,
          at,
        });
        items.push({
          id: primitives.id,
          displayName: primitives.displayName,
          externalModelId: primitives.externalModelId,
          providerId: primitives.providerId,
          providerName: provider.toPrimitives().name,
          hasApplicablePrice: applicablePrice !== null,
        });
      }
    }
    return items;
  }
}
