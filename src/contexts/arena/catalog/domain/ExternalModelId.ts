import { RequiredStringValueObject } from '../../shared/domain/RequiredStringValueObject';

// Trimmed, non-empty, stored exactly as entered after trimming. Uniqueness per
// provider is enforced by the repository/store, not by this value object.
export class ExternalModelId extends RequiredStringValueObject {
  protected constructor(value: string) {
    super(value);
  }

  static fromValue(value: string): ExternalModelId {
    return new ExternalModelId(value);
  }
}
