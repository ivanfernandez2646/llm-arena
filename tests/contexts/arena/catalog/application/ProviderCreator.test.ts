import { describe, expect, it } from 'vitest';
import { ProviderCreator } from '../../../../../src/contexts/arena/catalog/application/create/ProviderCreator';
import { ProviderNameAlreadyExists } from '../../../../../src/contexts/arena/catalog/domain/ProviderNameAlreadyExists';
import { InvalidProviderUrl } from '../../../../../src/contexts/arena/catalog/domain/InvalidProviderUrl';
import { ProviderRepositoryMock } from '../../../../../src/contexts/arena/catalog/application/find/__mocks__/ProviderRepositoryMock';
import { ClockMock } from '../../../../../src/contexts/arena/shared/domain/__mocks__/ClockMock';
import { UuidGeneratorMock } from '../../../../../src/contexts/arena/shared/domain/__mocks__/UuidGeneratorMock';

const command = {
  name: 'OpenRouter',
  baseUrl: 'https://openrouter.ai/api/v1',
  apiKeyEnv: 'OPENROUTER_API_KEY',
  sendSessionHeader: false,
};

describe('ProviderCreator', () => {
  it('saves a new active provider with a generated UUID and protocol openai_chat_completions', async () => {
    const repository = new ProviderRepositoryMock();
    const creator = new ProviderCreator(
      repository,
      new UuidGeneratorMock(['0d4d5567-e5c4-4b1e-9d84-6b6a2f8b1a01']),
      new ClockMock('2026-12-02T10:00:00.000Z'),
    );

    const provider = await creator.execute(command);

    expect(repository.saved).toHaveLength(1);
    const primitives = provider.toPrimitives();
    expect(primitives.id).toBe('0d4d5567-e5c4-4b1e-9d84-6b6a2f8b1a01');
    expect(primitives.active).toBe(true);
    expect(primitives.createdAt).toBe('2026-12-02T10:00:00.000Z');
  });

  it('rejects a duplicate name case-insensitively before saving', async () => {
    const repository = new ProviderRepositoryMock().willAnswerNameExists('OPENROUTER', true);
    const creator = new ProviderCreator(repository, new UuidGeneratorMock(), new ClockMock('2026-12-02T10:00:00.000Z'));

    await expect(creator.execute({ ...command, name: 'openrouter' })).rejects.toThrow(
      ProviderNameAlreadyExists,
    );
    expect(repository.saved).toHaveLength(0);
  });

  it('propagates domain validation failures without saving', async () => {
    const repository = new ProviderRepositoryMock();
    const creator = new ProviderCreator(repository, new UuidGeneratorMock(), new ClockMock('2026-12-02T10:00:00.000Z'));

    await expect(
      creator.execute({ ...command, baseUrl: 'http://example.com/v1' }),
    ).rejects.toThrow(InvalidProviderUrl);
    expect(repository.saved).toHaveLength(0);
  });
});
