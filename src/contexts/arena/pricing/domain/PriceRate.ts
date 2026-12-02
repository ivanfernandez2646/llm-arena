import Decimal from 'decimal.js-light';
import { RequiredStringValueObject } from '../../shared/domain/RequiredStringValueObject';
import { InvalidPriceRate } from './InvalidPriceRate';

const RATE_PATTERN = /^(0|[1-9][0-9]*)(\.[0-9]{1,18})?$/;

export class PriceRate extends RequiredStringValueObject {
  private constructor(value: string) {
    super(PriceRate.canonicalize(value));
  }

  static fromValue(value: string): PriceRate {
    if (!RATE_PATTERN.test(value)) {
      throw new InvalidPriceRate(value);
    }
    return new PriceRate(value);
  }

  static zero(): PriceRate {
    return new PriceRate('0');
  }

  private static canonicalize(input: string): string {
    let canonical = new Decimal(input).toFixed();
    if (canonical.includes('.')) {
      canonical = canonical.replace(/0+$/, '').replace(/\.$/, '');
    }
    return canonical === '-0' ? '0' : canonical;
  }
}
