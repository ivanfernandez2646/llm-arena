import { InvalidArgumentError } from '../../shared/domain/InvalidArgumentError';
import { RequiredStringValueObject } from '../../shared/domain/RequiredStringValueObject';

const MAX_LENGTH = 120;

// Trimmed, non-empty, at most 120 characters. Uniqueness is case-insensitive and is
// enforced by the repository/store, not by this value object.
export class ProviderName extends RequiredStringValueObject {
  protected constructor(value: string) {
    super(value);
    if (this.value.length > MAX_LENGTH) {
      throw new InvalidArgumentError(`${new.target.name} must not exceed ${MAX_LENGTH} characters`);
    }
  }

  static fromValue(value: string): ProviderName {
    return new ProviderName(value);
  }
}
