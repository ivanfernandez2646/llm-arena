import { describe, expect, it, vi } from 'vitest';
import { PriceVersionCreator } from '../../../../../src/contexts/arena/pricing/application/create/PriceVersionCreator';
import { PriceVersionRepositoryMock } from '../../../../../src/contexts/arena/pricing/application/find/__mocks__/PriceVersionRepositoryMock';
import { ClockMock } from '../../../../../src/contexts/arena/shared/domain/__mocks__/ClockMock';
import { UuidGeneratorMock } from '../../../../../src/contexts/arena/shared/domain/__mocks__/UuidGeneratorMock';
import { ModelFinder } from '../../../../../src/contexts/arena/catalog/application/find/ModelFinder';
import { ModelRepositoryMock } from '../../../../../src/contexts/arena/catalog/application/find/__mocks__/ModelRepositoryMock';
import { ModelMother } from '../../catalog/domain/Model.mother';
import { ModelNotFound } from '../../../../../src/contexts/arena/catalog/domain/ModelNotFound';
import { MotherCreator } from '../../../../support/MotherCreator';

function modelFinderWith(models: (ReturnType<typeof ModelMother.create> | null)[]): {
  finder: ModelFinder;
  repository: ModelRepositoryMock;
} {
  const repository = new ModelRepositoryMock();
  for (const model of models) {
    if (model !== null) {
      repository.willFind(model.toPrimitives().id, model);
    }
  }
  return { finder: new ModelFinder(repository), repository };
}

describe('PriceVersionCreator', () => {
  const clock = new ClockMock('2026-12-01T10:00:00.000Z');

  it('saves a valid version once for an existing model', async () => {
    const model = ModelMother.create();
    const { finder } = modelFinderWith([model]);
    const repository = new PriceVersionRepositoryMock();
    const creator = new PriceVersionCreator(
      finder,
      repository,
      new UuidGeneratorMock([MotherCreator.uuid()]),
      clock,
    );

    const version = await creator.execute({
      modelId: model.toPrimitives().id,
      inputUsdPerMillion: '1.50',
      outputUsdPerMillion: '2',
      effectiveFrom: '2026-12-01T10:00:00+01:00',
      sourceUrl: 'https://example.com/pricing',
      note: 'Initial price',
    });

    expect(repository.saved).toHaveLength(1);
    const primitives = version.toPrimitives();
    expect(primitives.modelId).toBe(model.toPrimitives().id);
    expect(primitives.inputUsdPerMillion).toBe('1.5');
    expect(primitives.outputUsdPerMillion).toBe('2');
    expect(primitives.effectiveFrom).toBe('2026-12-01T09:00:00.000Z');
    expect(primitives.createdAt).toBe('2026-12-01T10:00:00.000Z');
    expect(primitives.sourceUrl).toBe('https://example.com/pricing');
    expect(primitives.note).toBe('Initial price');
  });

  it('rejects a missing model through the ModelFinder without saving (spec 002 §4.4)', async () => {
    const missingId = MotherCreator.uuid();
    const { finder } = modelFinderWith([]);
    const repository = new PriceVersionRepositoryMock();
    const creator = new PriceVersionCreator(
      finder,
      repository,
      new UuidGeneratorMock(),
      clock,
    );

    await expect(
      creator.execute({
        modelId: missingId,
        inputUsdPerMillion: '1',
        outputUsdPerMillion: '2',
        effectiveFrom: '2026-12-01T10:00:00.000Z',
      }),
    ).rejects.toThrow(ModelNotFound);
    expect(repository.saved).toHaveLength(0);
  });

  it('skips empty sourceUrl and note instead of storing blanks', async () => {
    const model = ModelMother.create();
    const { finder } = modelFinderWith([model]);
    const repository = new PriceVersionRepositoryMock();
    const creator = new PriceVersionCreator(
      finder,
      repository,
      new UuidGeneratorMock(),
      clock,
    );

    const version = await creator.execute({
      modelId: model.toPrimitives().id,
      inputUsdPerMillion: '0',
      outputUsdPerMillion: '0',
      effectiveFrom: '2026-12-01T10:00:00.000Z',
      sourceUrl: '   ',
      note: '   ',
    });

    expect(version.toPrimitives().sourceUrl).toBeNull();
    expect(version.toPrimitives().note).toBeNull();
  });

  it('allows a future-dated version: it simply does not apply before its instant', async () => {
    const model = ModelMother.create();
    const { finder } = modelFinderWith([model]);
    const repository = new PriceVersionRepositoryMock();
    const creator = new PriceVersionCreator(
      finder,
      repository,
      new UuidGeneratorMock(),
      clock,
    );

    const version = await creator.execute({
      modelId: model.toPrimitives().id,
      inputUsdPerMillion: '1',
      outputUsdPerMillion: '1',
      effectiveFrom: '2099-01-01T00:00:00.000Z',
    });

    expect(version.isApplicableAt(clock.nowIso())).toBe(false);
  });

  it('never mutates an existing version: each save is a fresh insert', async () => {
    const model = ModelMother.create();
    const { finder } = modelFinderWith([model]);
    const repository = new PriceVersionRepositoryMock();
    const creator = new PriceVersionCreator(
      finder,
      repository,
      new UuidGeneratorMock(),
      clock,
    );

    await creator.execute({
      modelId: model.toPrimitives().id,
      inputUsdPerMillion: '1',
      outputUsdPerMillion: '1',
      effectiveFrom: '2026-12-01T10:00:00.000Z',
    });
    await creator.execute({
      modelId: model.toPrimitives().id,
      inputUsdPerMillion: '2',
      outputUsdPerMillion: '2',
      effectiveFrom: '2026-12-01T10:00:00.000Z',
    });

    expect(repository.saved).toHaveLength(2);
    expect(new Set(repository.saved.map((v) => v.toPrimitives().id))).toHaveLength(2);
  });
});
