import { describe, expect, it } from 'vitest';
import { CatalogFinder } from '../../../../../src/contexts/arena/catalog/application/find/CatalogFinder';
import { ModelRepositoryMock } from '../../../../../src/contexts/arena/catalog/application/find/__mocks__/ModelRepositoryMock';
import { ProviderRepositoryMock } from '../../../../../src/contexts/arena/catalog/application/find/__mocks__/ProviderRepositoryMock';
import { ProviderMother } from '../domain/Provider.mother';
import { ModelMother } from '../domain/Model.mother';
import { MotherCreator } from '../../../../support/MotherCreator';

describe('CatalogFinder', () => {
  it('returns active models of active providers with provider name and hasApplicablePrice false', async () => {
    const providerId = MotherCreator.uuid();
    const provider = ProviderMother.create({ id: providerId, name: 'OpenRouter', active: true });
    const model = ModelMother.create({ providerId, displayName: 'GPT mini' });
    const providerRepository = new ProviderRepositoryMock().willReturn([provider]);
    const modelRepository = new ModelRepositoryMock().willSearchReturn([model]);
    const finder = new CatalogFinder(providerRepository, modelRepository);

    const items = await finder.execute();

    expect(items).toEqual([
      {
        id: model.toPrimitives().id,
        displayName: 'GPT mini',
        externalModelId: model.toPrimitives().externalModelId,
        providerId,
        providerName: 'OpenRouter',
        hasApplicablePrice: false,
      },
    ]);
  });

  it('excludes inactive models', async () => {
    const providerId = MotherCreator.uuid();
    const providerRepository = new ProviderRepositoryMock().willReturn([
      ProviderMother.create({ id: providerId, active: true }),
    ]);
    const modelRepository = new ModelRepositoryMock().willSearchReturn([]);
    const finder = new CatalogFinder(providerRepository, modelRepository);

    expect(await finder.execute()).toEqual([]);
  });

  it('excludes models of inactive providers without querying their models', async () => {
    const providerRepository = new ProviderRepositoryMock().willReturn([
      ProviderMother.create({ active: false }),
    ]);
    const modelRepository = new ModelRepositoryMock();
    const finder = new CatalogFinder(providerRepository, modelRepository);

    expect(await finder.execute()).toEqual([]);
    expect(modelRepository.saved).toHaveLength(0);
  });

  it('groups models under their provider name', async () => {
    const providerId = MotherCreator.uuid();
    const providerRepository = new ProviderRepositoryMock().willReturn([
      ProviderMother.create({ id: providerId, name: 'Google AI Studio', active: true }),
    ]);
    const modelRepository = new ModelRepositoryMock().willSearchReturn([
      ModelMother.create({ providerId }),
      ModelMother.create({ providerId }),
    ]);
    const finder = new CatalogFinder(providerRepository, modelRepository);

    const items = await finder.execute();

    expect(items).toHaveLength(2);
    expect(items.every((item) => item.providerName === 'Google AI Studio')).toBe(true);
  });
});
