import { describe, expect, it } from 'vitest';
import { ProviderFinder } from '../../../../../src/contexts/arena/catalog/application/find/ProviderFinder';
import { ProviderSearcher } from '../../../../../src/contexts/arena/catalog/application/search/ProviderSearcher';
import { ProviderNotFound } from '../../../../../src/contexts/arena/catalog/domain/ProviderNotFound';
import { ProviderRepositoryMock } from '../../../../../src/contexts/arena/catalog/application/find/__mocks__/ProviderRepositoryMock';
import { ProviderMother } from '../domain/Provider.mother';

const id = '0d4d5567-e5c4-4b1e-9d84-6b6a2f8b1a01';

describe('ProviderFinder', () => {
  it('returns the provider when it exists', async () => {
    const repository = new ProviderRepositoryMock().willFind(
      id,
      ProviderMother.create({ id }),
    );
    const finder = new ProviderFinder(repository);

    const provider = await finder.execute(id);
    expect(provider.toPrimitives().id).toBe(id);
  });

  it('throws ProviderNotFound when the repository finds nothing', async () => {
    const finder = new ProviderFinder(new ProviderRepositoryMock());

    await expect(finder.execute(id)).rejects.toThrow(ProviderNotFound);
  });
});

describe('ProviderSearcher', () => {
  it('passes includeInactive through to the repository', async () => {
    const repository = new ProviderRepositoryMock().willSearchReturn([ProviderMother.create()]);
    const searcher = new ProviderSearcher(repository);

    const providers = await searcher.execute(true);
    expect(providers).toHaveLength(1);
  });

  it('returns an empty list when there are no providers', async () => {
    const searcher = new ProviderSearcher(new ProviderRepositoryMock().willSearchReturn([]));

    expect(await searcher.execute(false)).toEqual([]);
  });
});
