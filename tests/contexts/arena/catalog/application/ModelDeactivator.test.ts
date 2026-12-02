import { describe, expect, it } from 'vitest';
import { ModelDeactivator } from '../../../../../src/contexts/arena/catalog/application/deactivate/ModelDeactivator';
import { ModelNotFound } from '../../../../../src/contexts/arena/catalog/domain/ModelNotFound';
import { ModelRepositoryMock } from '../../../../../src/contexts/arena/catalog/application/find/__mocks__/ModelRepositoryMock';
import { ClockMock } from '../../../../../src/contexts/arena/shared/domain/__mocks__/ClockMock';
import { ModelMother } from '../domain/Model.mother';
import { MotherCreator } from '../../../../support/MotherCreator';

describe('ModelDeactivator', () => {
  it('deactivates an active model and saves it', async () => {
    const existing = ModelMother.create({ active: true });
    const repository = new ModelRepositoryMock().willFind(existing.toPrimitives().id, existing);
    const deactivator = new ModelDeactivator(repository, new ClockMock('2026-12-02T11:00:00.000Z'));

    await deactivator.execute(existing.toPrimitives().id);

    expect(repository.saved).toHaveLength(1);
    expect(repository.saved[0]?.toPrimitives().active).toBe(false);
    expect(repository.saved[0]?.toPrimitives().updatedAt).toBe('2026-12-02T11:00:00.000Z');
  });

  it('is idempotent: deactivating an already inactive model still succeeds', async () => {
    const existing = ModelMother.create({ active: false });
    const repository = new ModelRepositoryMock().willFind(existing.toPrimitives().id, existing);
    const deactivator = new ModelDeactivator(repository, new ClockMock('2026-12-02T11:00:00.000Z'));

    await deactivator.execute(existing.toPrimitives().id);

    expect(repository.saved).toHaveLength(1);
    expect(repository.saved[0]?.toPrimitives().active).toBe(false);
  });

  it('throws ModelNotFound for an unknown id without saving', async () => {
    const repository = new ModelRepositoryMock();
    const deactivator = new ModelDeactivator(repository, new ClockMock('2026-12-02T11:00:00.000Z'));
    const id = MotherCreator.uuid();

    await expect(deactivator.execute(id)).rejects.toThrow(ModelNotFound);
    expect(repository.saved).toHaveLength(0);
  });
});
