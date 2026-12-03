import Decimal from 'decimal.js-light';
import { InvalidArgumentError } from '../../shared/domain/InvalidArgumentError';

const AMOUNT_PATTERN = /^(0|[1-9][0-9]*)(\.[0-9]+)?$/;

export class GenerationThroughput {
  private constructor(readonly tokensPerSecond: string) {}

  static fromValue(value: number | string | null): GenerationThroughput {
    if (value === null) {
      throw new InvalidArgumentError('GenerationThroughput requires a value; use absence in the aggregate');
    }
    let canonical: string;
    try {
      canonical = new Decimal(value).toFixed();
    } catch {
      throw new InvalidArgumentError(`"${String(value)}" is not a valid generation throughput`);
    }
    if (canonical.includes('.')) {
      canonical = canonical.replace(/0+$/, '').replace(/\.$/, '');
    }
    if (!AMOUNT_PATTERN.test(canonical)) {
      throw new InvalidArgumentError(
        `"${String(value)}" is not a valid non-negative generation throughput`,
      );
    }
    return new GenerationThroughput(canonical);
  }
}
