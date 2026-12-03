import type { PriceRate } from './runSimulation';
import { findPriceVersionOn, formatPriceLabel } from './priceVersions';
import type { Catalog, CatalogModel, ModelSnapshot } from './types';

export interface RunTarget {
  model: CatalogModel;
  snapshot: ModelSnapshot;
  pricing: PriceRate;
  providerReportsCost: boolean;
}

/** Resolves the provider, model and price version that apply on a day, freezing them as a snapshot. */
export function resolveRunTargets(catalog: Catalog, modelIds: string[], day: string): RunTarget[] {
  return modelIds.flatMap(modelId => {
    const model = catalog.models.find(candidate => candidate.id === modelId);
    if (!model) return [];

    const provider = catalog.providers.find(candidate => candidate.id === model.providerId);
    const price = findPriceVersionOn(catalog.prices, model.id, day);
    if (!provider || !price) return [];

    return [
      {
        model,
        snapshot: {
          providerId: provider.id,
          providerName: provider.name,
          displayName: model.displayName,
          nativeId: model.nativeId,
          priceLabel: formatPriceLabel(price),
        },
        pricing: {
          inputUsdPerMillion: price.inputUsdPerMillion,
          outputUsdPerMillion: price.outputUsdPerMillion,
        },
        providerReportsCost: provider.reportsCost,
      },
    ];
  });
}
