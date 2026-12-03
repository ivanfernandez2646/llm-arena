import { describe, expect, it } from 'vitest';
import { groupCatalogByProvider, type CatalogItem } from '../../../src/components/benchmark/catalogGroups';

function item(overrides: Partial<CatalogItem> = {}): CatalogItem {
  return {
    id: overrides.id ?? crypto.randomUUID(),
    displayName: 'Model',
    externalModelId: 'vendor/model',
    providerId: 'provider-1',
    providerName: 'Provider',
    hasApplicablePrice: true,
    ...overrides,
  };
}

describe('groupCatalogByProvider', () => {
  it('groups models by provider name and sorts providers and models alphabetically', () => {
    const groups = groupCatalogByProvider([
      item({ id: 'm2', displayName: 'Zeta', providerName: 'OpenCode' }),
      item({ id: 'm1', displayName: 'Alpha', providerName: 'OpenRouter' }),
      item({ id: 'm3', displayName: 'Beta', providerName: 'OpenCode' }),
    ]);
    expect(groups.map((group) => group.providerName)).toEqual(['OpenCode', 'OpenRouter']);
    expect(groups[0]?.models.map((model) => model.id)).toEqual(['m3', 'm2']);
  });

  it('keeps only active catalog entries handed over by the API contract', () => {
    const groups = groupCatalogByProvider([
      item({ id: 'm1' }),
      item({ id: 'm2', providerName: 'Other' }),
    ]);
    expect(groups).toHaveLength(2);
  });

  it('drops duplicated model IDs defensively', () => {
    const groups = groupCatalogByProvider([item({ id: 'm1' }), item({ id: 'm1' })]);
    expect(groups[0]?.models).toHaveLength(1);
  });

  it('returns an empty grouping for an empty catalog', () => {
    expect(groupCatalogByProvider([])).toEqual([]);
  });
});
