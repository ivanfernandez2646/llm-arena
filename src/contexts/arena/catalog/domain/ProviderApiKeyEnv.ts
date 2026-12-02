import { RequiredStringValueObject } from '../../shared/domain/RequiredStringValueObject';
import { InvalidApiKeyEnv } from './InvalidApiKeyEnv';

// Environment-variable identifier only, never the secret value itself
// (docs/domain-model.md §2.1).
const ENV_IDENTIFIER_PATTERN = /^[A-Z][A-Z0-9_]*$/;

export class ProviderApiKeyEnv extends RequiredStringValueObject {
  protected constructor(value: string) {
    super(value);
    if (!ENV_IDENTIFIER_PATTERN.test(this.value)) {
      throw new InvalidApiKeyEnv(
        `${new.target.name} must be a valid environment-variable identifier`,
      );
    }
  }

  static fromValue(value: string): ProviderApiKeyEnv {
    return new ProviderApiKeyEnv(value);
  }
}
