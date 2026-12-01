import type { ProviderPrimitives } from '../../../../../src/contexts/arena/catalog/domain/Provider';
import { Provider } from '../../../../../src/contexts/arena/catalog/domain/Provider';

export function providerPrimitivesMother(overrides: Partial<ProviderPrimitives> = {}): ProviderPrimitives {
  return {
    id: '0d4d5567-e5c4-4b1e-9d84-6b6a2f8b1a01',
    name: 'OpenRouter',
    baseUrl: 'https://openrouter.ai/api/v1',
    apiKeyEnv: 'OPENROUTER_API_KEY',
    sendSessionHeader: false,
    active: true,
    createdAt: '2026-12-01T10:00:00.000Z',
    updatedAt: '2026-12-01T10:00:00.000Z',
    ...overrides,
  };
}

export function providerMother(overrides: Partial<ProviderPrimitives> = {}): Provider {
  return Provider.fromPrimitives(providerPrimitivesMother(overrides));
}
