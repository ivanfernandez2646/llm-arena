import { InvalidArgumentError } from '../../shared/domain/InvalidArgumentError';

const RATE_PATTERN = /^(0|[1-9][0-9]*)(\.[0-9]{1,18})?$/;

export interface PriceSnapshotPrimitives {
  priceId: string | null;
  inputRate: string | null;
  outputRate: string | null;
}

export class PriceSnapshot {
  private constructor(readonly primitives: PriceSnapshotPrimitives) {}

  static fromPrimitives(primitives: PriceSnapshotPrimitives): PriceSnapshot {
    const { priceId, inputRate, outputRate } = primitives;
    if (inputRate === null !== (outputRate === null)) {
      throw new InvalidArgumentError('A price snapshot carries both rates or none');
    }
    for (const rate of [inputRate, outputRate]) {
      if (rate !== null && !RATE_PATTERN.test(rate)) {
        throw new InvalidArgumentError(`"${rate}" is not a valid price snapshot rate`);
      }
    }
    return new PriceSnapshot({ priceId, inputRate, outputRate });
  }

  static none(): PriceSnapshot {
    return new PriceSnapshot({ priceId: null, inputRate: null, outputRate: null });
  }

  get hasPrice(): boolean {
    return this.primitives.inputRate !== null;
  }
}
