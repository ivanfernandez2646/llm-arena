import { UuidValueObject } from '../../shared/domain/UuidValueObject';

export class ProviderId extends UuidValueObject {
  static fromValue(value: string): ProviderId {
    return new ProviderId(value);
  }
}
