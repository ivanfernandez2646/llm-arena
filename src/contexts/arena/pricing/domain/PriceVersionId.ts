import { UuidValueObject } from '../../shared/domain/UuidValueObject';

export class PriceVersionId extends UuidValueObject {
  static fromValue(value: string): PriceVersionId {
    return new PriceVersionId(value);
  }
}
