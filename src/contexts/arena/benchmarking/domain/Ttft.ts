import { InvalidArgumentError } from '../../shared/domain/InvalidArgumentError';

export class Ttft {
  private constructor(readonly ms: number | null) {}

  static fromValue(ms: number | null): Ttft {
    if (ms === null) {
      return new Ttft(null);
    }
    if (!Number.isInteger(ms) || ms < 0) {
      throw new InvalidArgumentError('Ttft must be null or a non-negative integer');
    }
    return new Ttft(ms);
  }
}
