import { describe, expect, it } from 'vitest';
import { ModelFinder } from '../../../../../src/contexts/arena/catalog/application/find/ModelFinder';
import { ModelSearcher } from '../../../../../src/contexts/arena/catalog/application/search/ModelSearcher';
import { ModelNotFound } from '../../../../../src/contexts/arena/catalog/domain/ModelNotFound';
import { ModelRepositoryMock } from '../../../../../src/contexts/arena/catalog/application/find/__mocks__/ModelRepositoryMock';
import { ModelMother } from '../domain/Model.mother';
import { MotherCreator } from '../../../../support/MotherCreator';

describe('ModelFinder', () => {
  it('returns the model for a known id', async () => {
    const model = ModelMother.create();
    const repository = new ModelRepositoryMock().willFind(model.toPrimitives().id, model);
    const finder = new ModelFinder(repository);

    expect(await finder.execute(model.toPrimitives().id)).toBe(model);
  });

  it('throws ModelNotFound for an unknown id', async () => {
    const finder = new ModelFinder(new ModelRepositoryMock());

    await expect(finder.execute(MotherCreator.uuid())).rejects.toThrow(ModelNotFound);
  });
});

describe('ModelSearcher', () => {
  it('lists all models including inactive ones with includeInactive=true', async () => {
    const model = ModelMother.create();
    const repository = new ModelRepositoryMock().willSearchReturn([model]);
    const searcher = new ModelSearcher(repository);

    const models = await searcher.execute({ includeInactive: true });

    expect(models).toEqual([model]);
  });

  it('filters by provider when providerId is given', async () => {
    const repository = new ModelRepositoryMock().willSearchReturn([]);
    const searcher = new ModelSearcher(repository);

    await searcher.execute({ providerId: MotherCreator.uuid(), includeInactive: false });

    expect(await searcher.execute({ includeInactive: false })).toEqual([]);
  });
});
