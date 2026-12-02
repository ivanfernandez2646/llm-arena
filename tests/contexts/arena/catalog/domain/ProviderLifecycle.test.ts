import { describe, expect, it } from 'vitest';
import { PROVIDER_PROTOCOL, Provider } from '../../../../../src/contexts/arena/catalog/domain/Provider';
import { ProviderApiKeyEnv } from '../../../../../src/contexts/arena/catalog/domain/ProviderApiKeyEnv';
import { ProviderBaseUrl } from '../../../../../src/contexts/arena/catalog/domain/ProviderBaseUrl';
import { ProviderId } from '../../../../../src/contexts/arena/catalog/domain/ProviderId';
import { ProviderName } from '../../../../../src/contexts/arena/catalog/domain/ProviderName';
import { InvalidApiKeyEnv } from '../../../../../src/contexts/arena/catalog/domain/InvalidApiKeyEnv';
import { InvalidProviderUrl } from '../../../../../src/contexts/arena/catalog/domain/InvalidProviderUrl';
import { InvalidArgumentError } from '../../../../../src/contexts/arena/shared/domain/InvalidArgumentError';
import { ProviderMother } from './Provider.mother';

const created = '2026-12-02T10:00:00.000Z';
const updated = '2026-12-02T11:00:00.000Z';

function createRequest(overrides: {
  id?: ProviderId;
  name?: ProviderName;
  baseUrl?: ProviderBaseUrl;
  apiKeyEnv?: ProviderApiKeyEnv;
} = {}) {
  return {
    id: overrides.id ?? ProviderId.fromValue('0d4d5567-e5c4-4b1e-9d84-6b6a2f8b1a01'),
    name: overrides.name ?? ProviderName.fromValue('OpenRouter'),
    baseUrl:
      overrides.baseUrl ?? ProviderBaseUrl.fromValue('https://openrouter.ai/api/v1'),
    apiKeyEnv: overrides.apiKeyEnv ?? ProviderApiKeyEnv.fromValue('OPENROUTER_API_KEY'),
    sendSessionHeader: false,
    createdAt: created,
  };
}

describe('Provider.create', () => {
  it('creates an active provider from instantiated value objects, with the fixed protocol', () => {
    const provider = Provider.create(
      createRequest({ name: ProviderName.fromValue('  OpenRouter  ') }),
    );

    const primitives = provider.toPrimitives();
    expect(primitives.name).toBe('OpenRouter');
    expect(primitives.active).toBe(true);
    expect(primitives.createdAt).toBe(created);
    expect(primitives.updatedAt).toBe(created);
  });

  it('never takes the protocol as user input: it is fixed to openai_chat_completions', () => {
    expect(PROVIDER_PROTOCOL).toBe('openai_chat_completions');
    expect(Provider.create(createRequest()).toPrimitives().id).toBe(
      '0d4d5567-e5c4-4b1e-9d84-6b6a2f8b1a01',
    );
  });

  it('is the value object that rejects the invalid values, before entering the aggregate', () => {
    expect(() => ProviderBaseUrl.fromValue('http://example.com/v1')).toThrow(InvalidProviderUrl);
    expect(() => ProviderApiKeyEnv.fromValue('not-valid')).toThrow(InvalidApiKeyEnv);
    expect(() => ProviderName.fromValue('   ')).toThrow(InvalidArgumentError);
  });
});

describe('Provider.update', () => {
  it('changes only the provided value objects and refreshes updatedAt', () => {
    const original = ProviderMother.create();
    const provider = original.update(
      {
        baseUrl: ProviderBaseUrl.fromValue('https://openrouter.ai/api/v2'),
        sendSessionHeader: true,
      },
      updated,
    );

    const primitives = provider.toPrimitives();
    expect(primitives.baseUrl).toBe('https://openrouter.ai/api/v2');
    expect(primitives.sendSessionHeader).toBe(true);
    expect(primitives.name).toBe(original.toPrimitives().name);
    expect(primitives.createdAt).toBe(original.toPrimitives().createdAt);
    expect(primitives.updatedAt).toBe(updated);
  });

  it('can reactivate a provider through an instantiated update', () => {
    const reactivated = ProviderMother.create({ active: false }).update({ active: true }, updated);
    expect(reactivated.toPrimitives().active).toBe(true);
  });
});

describe('Provider.deactivate', () => {
  it('sets active to false and preserves history fields', () => {
    const original = ProviderMother.create();
    const primitives = original.deactivate(updated).toPrimitives();
    expect(primitives.active).toBe(false);
    expect(primitives.createdAt).toBe(original.toPrimitives().createdAt);
    expect(primitives.updatedAt).toBe(updated);
  });

  it('is idempotent: deactivating an inactive provider keeps it inactive', () => {
    const once = ProviderMother.create().deactivate(updated);
    const twice = once.deactivate('2026-12-03T10:00:00.000Z');
    expect(twice.toPrimitives().active).toBe(false);
  });
});

describe('Provider.fromPrimitives', () => {
  it('still validates stored values on rehydration', () => {
    expect(() => ProviderMother.create({ baseUrl: 'not-a-url' })).toThrow(InvalidProviderUrl);
    expect(() => ProviderMother.create({ apiKeyEnv: 'invalid' })).toThrow(InvalidApiKeyEnv);
    expect(() => ProviderMother.create({ name: '  ' })).toThrow(InvalidArgumentError);
  });
});
