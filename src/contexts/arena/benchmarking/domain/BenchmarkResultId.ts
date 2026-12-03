import { UuidValueObject } from '../../shared/domain/UuidValueObject';

export class BenchmarkResultId extends UuidValueObject {
  static fromValue(value: string): BenchmarkResultId {
    return new BenchmarkResultId(value);
  }
}
