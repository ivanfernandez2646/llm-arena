import { describe, expect, it } from 'vitest';
import { ProviderDeactivator } from '../../../../../src/contexts/arena/catalog/application/deactivate/ProviderDeactivator';
import { ProviderNotFound } from '../../../../../src/contexts/arena/catalog/domain/ProviderNotFound';
import { ProviderRepositoryMock } from '../../../../../src/contexts/arena/catalog/application/find/__mocks__/ProviderRepositoryMock';
import { ClockMock } from '../../../../../src/contexts/arena/shared/domain/__mocks__/ClockMock';
import { ProviderMother } from '../domain/Provider.mother';

const id = '0d4d5567-e5c4-4b1e-9d84-6b6a2f8b1a01';

describe('ProviderDeactivator', () => {
  it('deactivates an existing provider without changing its other fields', async () => {
    const original = ProviderMother.create();
    const repository = new ProviderRepositoryMock().willFind(id, original);
    const deactivator = new ProviderDeactivator(repository, new ClockMock('2026-12-02T12:00:00.000Z'));

    await deactivator.execute(id);

    expect(repository.saved).toHaveLength(1);
    const primitives = repository.saved[0]?.toPrimitives();
    expect(primitives?.active).toBe(false);
    expect(primitives?.name).toBe(original.toPrimitives().name);
    expect(primitives?.updatedAt).toBe('2026-12-02T12:00:00.000Z');
  });

  it('is idempotent for an already inactive provider', async () => {
    const repository = new ProviderRepositoryMock().willFind(
      id,
      ProviderMother.create({ active: false }),
    );
    const deactivator = new ProviderDeactivator(repository, new ClockMock('2026-12-02T12:00:00.000Z'));

    await deactivator.execute(id);

    expect(repository.saved[0]?.toPrimitives().active).toBe(false);
  });

  it('throws ProviderNotFound for an unknown id', async () => {
    const repository = new ProviderRepositoryMock();
    const deactivator = new ProviderDeactivator(repository, new ClockMock('2026-12-02T12:00:00.000Z'));

    await expect(deactivator.execute(id)).rejects.toThrow(ProviderNotFound);
    expect(repository.saved).toHaveLength(0);
  });
});
