import { describe, expect, it } from 'vitest';
import { ModelUpdater } from '../../../../../src/contexts/arena/catalog/application/update/ModelUpdater';
import { ModelNotFound } from '../../../../../src/contexts/arena/catalog/domain/ModelNotFound';
import { ModelAlreadyExists } from '../../../../../src/contexts/arena/catalog/domain/ModelAlreadyExists';
import { ModelRepositoryMock } from '../../../../../src/contexts/arena/catalog/application/find/__mocks__/ModelRepositoryMock';
import { ClockMock } from '../../../../../src/contexts/arena/shared/domain/__mocks__/ClockMock';
import { ModelMother } from '../domain/Model.mother';
import { MotherCreator } from '../../../../support/MotherCreator';

const clock = new ClockMock('2026-12-02T11:00:00.000Z');

describe('ModelUpdater', () => {
  it('updates only the provided fields and preserves immutable ones', async () => {
    const existing = ModelMother.create({ displayName: 'Original', active: true });
    const repository = new ModelRepositoryMock().willFind(existing.toPrimitives().id, existing);
    const updater = new ModelUpdater(repository, clock);

    const updated = await updater.execute({
      id: existing.toPrimitives().id,
      displayName: 'Renamed',
      active: false,
    });

    const primitives = updated.toPrimitives();
    expect(primitives.displayName).toBe('Renamed');
    expect(primitives.active).toBe(false);
    expect(primitives.externalModelId).toBe(existing.toPrimitives().externalModelId);
    expect(primitives.providerId).toBe(existing.toPrimitives().providerId);
    expect(primitives.createdAt).toBe(existing.toPrimitives().createdAt);
    expect(primitives.updatedAt).toBe('2026-12-02T11:00:00.000Z');
    expect(repository.saved).toHaveLength(1);
  });

  it('throws ModelNotFound for an unknown id without saving', async () => {
    const repository = new ModelRepositoryMock();
    const updater = new ModelUpdater(repository, clock);
    const id = MotherCreator.uuid();

    await expect(updater.execute({ id, displayName: 'Ghost' })).rejects.toThrow(ModelNotFound);
    expect(repository.saved).toHaveLength(0);
  });

  it('rejects renaming the external ID to an existing one with 409-equivalent error', async () => {
    const existing = ModelMother.create({ externalModelId: 'gpt-5-mini' });
    const repository = new ModelRepositoryMock()
      .willFind(existing.toPrimitives().id, existing)
      .willAnswerExternalIdExists(
        existing.toPrimitives().providerId,
        'other-model',
        true,
      );
    const updater = new ModelUpdater(repository, clock);

    await expect(
      updater.execute({ id: existing.toPrimitives().id, externalModelId: 'other-model' }),
    ).rejects.toThrow(ModelAlreadyExists);
    expect(repository.saved).toHaveLength(0);
  });

  it('keeps its own external ID on update without a conflict', async () => {
    const existing = ModelMother.create({ externalModelId: 'gpt-5-mini' });
    const repository = new ModelRepositoryMock().willFind(existing.toPrimitives().id, existing);
    const updater = new ModelUpdater(repository, clock);

    const updated = await updater.execute({
      id: existing.toPrimitives().id,
      externalModelId: 'gpt-5-mini',
    });

    expect(updated.toPrimitives().externalModelId).toBe('gpt-5-mini');
    expect(repository.saved).toHaveLength(1);
  });
});
