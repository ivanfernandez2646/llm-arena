import { describe, expect, it } from 'vitest';
import { ProviderUpdater } from '../../../../../src/contexts/arena/catalog/application/update/ProviderUpdater';
import { ProviderNameAlreadyExists } from '../../../../../src/contexts/arena/catalog/domain/ProviderNameAlreadyExists';
import { ProviderNotFound } from '../../../../../src/contexts/arena/catalog/domain/ProviderNotFound';
import { ProviderRepositoryMock } from '../../../../../src/contexts/arena/catalog/application/find/__mocks__/ProviderRepositoryMock';
import { ClockMock } from '../../../../../src/contexts/arena/shared/domain/__mocks__/ClockMock';
import { ProviderMother } from '../domain/Provider.mother';

const id = '0d4d5567-e5c4-4b1e-9d84-6b6a2f8b1a01';

describe('ProviderUpdater', () => {
  it('applies only the provided changes and saves the updated aggregate', async () => {
    const repository = new ProviderRepositoryMock().willFind(id, ProviderMother.create());
    const updater = new ProviderUpdater(repository, new ClockMock('2026-12-02T12:00:00.000Z'));

    const provider = await updater.execute({ id, sendSessionHeader: true });

    expect(repository.saved).toHaveLength(1);
    const primitives = provider.toPrimitives();
    expect(primitives.sendSessionHeader).toBe(true);
    expect(primitives.baseUrl).toBe('https://openrouter.ai/api/v1');
    expect(primitives.updatedAt).toBe('2026-12-02T12:00:00.000Z');
  });

  it('throws ProviderNotFound for an unknown id', async () => {
    const repository = new ProviderRepositoryMock();
    const updater = new ProviderUpdater(repository, new ClockMock('2026-12-02T12:00:00.000Z'));

    await expect(updater.execute({ id })).rejects.toThrow(ProviderNotFound);
    expect(repository.saved).toHaveLength(0);
  });

  it('rejects renaming to an existing name of another provider', async () => {
    const repository = new ProviderRepositoryMock()
      .willFind(id, ProviderMother.create())
      .willAnswerNameExists('Google AI Studio', true);
    const updater = new ProviderUpdater(repository, new ClockMock('2026-12-02T12:00:00.000Z'));

    await expect(updater.execute({ id, name: 'Google AI Studio' })).rejects.toThrow(
      ProviderNameAlreadyExists,
    );
    expect(repository.saved).toHaveLength(0);
  });

  it('allows keeping the same name (self rename is not a conflict)', async () => {
    const repository = new ProviderRepositoryMock().willFind(id, ProviderMother.create());
    const updater = new ProviderUpdater(repository, new ClockMock('2026-12-02T12:00:00.000Z'));

    const provider = await updater.execute({ id, name: 'OpenRouter' });
    expect(provider.toPrimitives().name).toBe('OpenRouter');
    expect(repository.saved).toHaveLength(1);
  });

  it('deactivates through active: false', async () => {
    const repository = new ProviderRepositoryMock().willFind(id, ProviderMother.create());
    const updater = new ProviderUpdater(repository, new ClockMock('2026-12-02T12:00:00.000Z'));

    const provider = await updater.execute({ id, active: false });
    expect(provider.toPrimitives().active).toBe(false);
  });
});
