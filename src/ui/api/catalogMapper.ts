import type { CatalogItem } from '../../contexts/arena/catalog/application/find/CatalogFinder';
import type { Catalog, CatalogModel, Provider } from '../domain/types';

/** The catalog endpoint lists only active providers and models, with the fields the picker needs. */
export function toCatalog(items: CatalogItem[]): Catalog {
  const providers = new Map<string, Provider>();
  for (const item of items) {
    if (providers.has(item.providerId)) continue;
    providers.set(item.providerId, {
      id: item.providerId,
      name: item.providerName,
      baseUrl: '',
      credentialEnvVar: '',
      credentialConfigured: true,
      reportsCost: false,
      active: true,
    });
  }

  const models: CatalogModel[] = items.map(item => ({
    id: item.id,
    providerId: item.providerId,
    displayName: item.displayName,
    nativeId: item.externalModelId,
    active: true,
  }));

  return { providers: [...providers.values()], models, prices: [] };
}
