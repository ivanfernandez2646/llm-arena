import { InvalidArgumentError } from '../../shared/domain/InvalidArgumentError';

export class TotalTime {
  private constructor(readonly ms: number | null) {}

  static fromValue(ms: number | null): TotalTime {
    if (ms === null) {
      return new TotalTime(null);
    }
    if (!Number.isInteger(ms) || ms < 0) {
      throw new InvalidArgumentError('TotalTime must be null or a non-negative integer');
    }
    return new TotalTime(ms);
  }
}
