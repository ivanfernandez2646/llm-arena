import { describe, expect, it } from 'vitest';
import { ModelCreator } from '../../../../../src/contexts/arena/catalog/application/create/ModelCreator';
import { ModelAlreadyExists } from '../../../../../src/contexts/arena/catalog/domain/ModelAlreadyExists';
import { ProviderNotFound } from '../../../../../src/contexts/arena/catalog/domain/ProviderNotFound';
import { ModelRepositoryMock } from '../../../../../src/contexts/arena/catalog/application/find/__mocks__/ModelRepositoryMock';
import { ProviderRepositoryMock } from '../../../../../src/contexts/arena/catalog/application/find/__mocks__/ProviderRepositoryMock';
import { ClockMock } from '../../../../../src/contexts/arena/shared/domain/__mocks__/ClockMock';
import { UuidGeneratorMock } from '../../../../../src/contexts/arena/shared/domain/__mocks__/UuidGeneratorMock';
import { ProviderMother } from '../domain/Provider.mother';
import { ModelMother } from '../domain/Model.mother';
import { MotherCreator } from '../../../../support/MotherCreator';

const providerId = MotherCreator.uuid();

const command = {
  providerId,
  displayName: 'GPT mini',
  externalModelId: 'gpt-5-mini',
};

describe('ModelCreator', () => {
  it('saves a new active model with a generated UUID', async () => {
    const modelRepository = new ModelRepositoryMock();
    const providerRepository = new ProviderRepositoryMock().willFind(
      providerId,
      ProviderMother.create({ id: providerId }),
    );
    const creator = new ModelCreator(
      modelRepository,
      providerRepository,
      new UuidGeneratorMock(['3f6b1a2e-8c4d-4a5b-9e2f-7d8a1b2c3d01']),
      new ClockMock('2026-12-02T10:00:00.000Z'),
    );

    const model = await creator.execute(command);

    expect(modelRepository.saved).toHaveLength(1);
    const primitives = model.toPrimitives();
    expect(primitives.id).toBe('3f6b1a2e-8c4d-4a5b-9e2f-7d8a1b2c3d01');
    expect(primitives.providerId).toBe(providerId);
    expect(primitives.active).toBe(true);
    expect(primitives.createdAt).toBe('2026-12-02T10:00:00.000Z');
  });

  it('rejects a model for a provider that does not exist without saving', async () => {
    const modelRepository = new ModelRepositoryMock();
    const providerRepository = new ProviderRepositoryMock().willFind(providerId, null);
    const creator = new ModelCreator(
      modelRepository,
      providerRepository,
      new UuidGeneratorMock(),
      new ClockMock('2026-12-02T10:00:00.000Z'),
    );

    await expect(creator.execute(command)).rejects.toThrow(ProviderNotFound);
    expect(modelRepository.saved).toHaveLength(0);
  });

  it('rejects a duplicate external model ID for the same provider without saving', async () => {
    const modelRepository = new ModelRepositoryMock().willAnswerExternalIdExists(
      providerId,
      'gpt-5-mini',
      true,
    );
    const providerRepository = new ProviderRepositoryMock().willFind(
      providerId,
      ProviderMother.create({ id: providerId }),
    );
    const creator = new ModelCreator(
      modelRepository,
      providerRepository,
      new UuidGeneratorMock(),
      new ClockMock('2026-12-02T10:00:00.000Z'),
    );

    await expect(creator.execute(command)).rejects.toThrow(ModelAlreadyExists);
    expect(modelRepository.saved).toHaveLength(0);
  });

  it('allows the same external model ID under a different provider', async () => {
    const otherProviderId = MotherCreator.uuid();
    const modelRepository = new ModelRepositoryMock().willAnswerExternalIdExists(
      providerId,
      'gpt-5-mini',
      true,
    );
    const providerRepository = new ProviderRepositoryMock().willFind(
      otherProviderId,
      ProviderMother.create({ id: otherProviderId }),
    );
    const creator = new ModelCreator(
      modelRepository,
      providerRepository,
      new UuidGeneratorMock(),
      new ClockMock('2026-12-02T10:00:00.000Z'),
    );

    const model = await creator.execute({ ...command, providerId: otherProviderId });

    expect(modelRepository.saved).toHaveLength(1);
    expect(model.toPrimitives().providerId).toBe(otherProviderId);
  });

  it('propagates domain validation failures without saving', async () => {
    const modelRepository = new ModelRepositoryMock();
    const providerRepository = new ProviderRepositoryMock().willFind(
      providerId,
      ProviderMother.create({ id: providerId }),
    );
    const creator = new ModelCreator(
      modelRepository,
      providerRepository,
      new UuidGeneratorMock(),
      new ClockMock('2026-12-02T10:00:00.000Z'),
    );

    await expect(
      creator.execute({ ...command, displayName: '   ' }),
    ).rejects.toThrow(Error);
    expect(modelRepository.saved).toHaveLength(0);
    expect(ModelMother.create().toPrimitives().displayName.length).toBeGreaterThan(0);
  });
});
