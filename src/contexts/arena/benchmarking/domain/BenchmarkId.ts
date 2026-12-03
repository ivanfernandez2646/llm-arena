import { UuidValueObject } from '../../shared/domain/UuidValueObject';

export class BenchmarkId extends UuidValueObject {
  static fromValue(value: string): BenchmarkId {
    return new BenchmarkId(value);
  }
}
