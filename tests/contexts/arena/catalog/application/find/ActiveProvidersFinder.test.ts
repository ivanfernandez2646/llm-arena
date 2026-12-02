import { describe, expect, it } from 'vitest';
import { ActiveProvidersFinder } from '../../../../../../src/contexts/arena/catalog/application/find/ActiveProvidersFinder';
import { ProviderRepositoryMock } from '../../../../../../src/contexts/arena/catalog/application/find/__mocks__/ProviderRepositoryMock';
import { ProviderMother } from '../../domain/Provider.mother';

describe('ActiveProvidersFinder', () => {
  it('returns the repository result unchanged, without depending on Kysely', async () => {
    const provider = ProviderMother.create();
    const repository = new ProviderRepositoryMock().willReturn([provider]);
    const finder = new ActiveProvidersFinder(repository);

    const providers = await finder.execute();

    expect(providers).toHaveLength(1);
    expect(providers[0]?.toPrimitives().name).toBe(provider.toPrimitives().name);
  });

  it('returns an empty array when the repository finds none', async () => {
    const repository = new ProviderRepositoryMock().willReturn([]);
    const finder = new ActiveProvidersFinder(repository);

    expect(await finder.execute()).toEqual([]);
  });
});
