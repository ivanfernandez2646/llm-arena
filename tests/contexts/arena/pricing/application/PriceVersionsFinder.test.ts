import { describe, expect, it } from 'vitest';
import { PriceVersionsFinder } from '../../../../../src/contexts/arena/pricing/application/find/PriceVersionsFinder';
import { PriceVersionRepositoryMock } from '../../../../../src/contexts/arena/pricing/application/find/__mocks__/PriceVersionRepositoryMock';
import { PriceVersionMother } from '../domain/PriceVersion.mother';
import { MotherCreator } from '../../../../support/MotherCreator';

describe('PriceVersionsFinder', () => {
  it('returns the versions the repository answers for the model (newest first from the port)', async () => {
    const modelId = MotherCreator.uuid();
    const versions = [
      PriceVersionMother.create({ modelId, effectiveFrom: '2026-12-02T00:00:00.000Z' }),
      PriceVersionMother.create({ modelId, effectiveFrom: '2026-12-01T00:00:00.000Z' }),
    ];
    const repository = new PriceVersionRepositoryMock().willSearchByModelReturn(
      modelId,
      versions,
    );
    const finder = new PriceVersionsFinder(repository);

    const result = await finder.execute({ modelId });

    expect(result.map((version) => version.toPrimitives().effectiveFrom)).toEqual([
      '2026-12-02T00:00:00.000Z',
      '2026-12-01T00:00:00.000Z',
    ]);
  });

  it('returns an empty list for a model without versions', async () => {
    const repository = new PriceVersionRepositoryMock();
    const finder = new PriceVersionsFinder(repository);

    expect(await finder.execute({ modelId: MotherCreator.uuid() })).toEqual([]);
  });
});
