export interface CatalogItem {
  id: string;
  displayName: string;
  externalModelId: string;
  providerId: string;
  providerName: string;
  hasApplicablePrice: boolean;
}

export interface ProviderModelGroup {
  providerName: string;
  models: CatalogItem[];
}

export function groupCatalogByProvider(items: CatalogItem[]): ProviderModelGroup[] {
  const usable = items.filter(
    (item, index) =>
      item.id.length > 0 && items.findIndex((candidate) => candidate.id === item.id) === index,
  );
  const byProvider = new Map<string, CatalogItem[]>();
  for (const item of usable) {
    const models = byProvider.get(item.providerName) ?? [];
    models.push(item);
    byProvider.set(item.providerName, models);
  }
  return [...byProvider.entries()]
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([providerName, models]) => ({
      providerName,
      models: [...models].sort((a, b) => a.displayName.localeCompare(b.displayName)),
    }));
}
