import { UuidValueObject } from '../../shared/domain/UuidValueObject';

export class ModelId extends UuidValueObject {
  static fromValue(value: string): ModelId {
    return new ModelId(value);
  }
}
