import { faker } from '@faker-js/faker';
import type { ProviderPrimitives } from '../../../../../src/contexts/arena/catalog/domain/Provider';
import { Provider } from '../../../../../src/contexts/arena/catalog/domain/Provider';
import { MotherCreator } from '../../../../support/MotherCreator';

// Base URL stays deterministic: ProviderBaseUrl only allows HTTPS outside local
// development, and random URLs would break the local-HTTP exception tests.
export class ProviderMother {
  /** Random valid primitives, overridable field by field through `overrides`. */
  static random(overrides: Partial<ProviderPrimitives> = {}): ProviderPrimitives {
    return {
      id: MotherCreator.uuid(),
      name: MotherCreator.word(),
      baseUrl: 'https://openrouter.ai/api/v1',
      apiKeyEnv: 'OPENROUTER_API_KEY',
      sendSessionHeader: faker.datatype.boolean(),
      active: true,
      createdAt: MotherCreator.isoInstant(),
      updatedAt: MotherCreator.isoInstant(),
      ...overrides,
    };
  }

  static create(overrides: Partial<ProviderPrimitives> = {}): Provider {
    return Provider.fromPrimitives(ProviderMother.random(overrides));
  }
}
