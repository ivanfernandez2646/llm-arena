import { RequiredStringValueObject } from '../../shared/domain/RequiredStringValueObject';
import { InvalidPriceEffectiveFrom } from './InvalidPriceEffectiveFrom';

const EFFECTIVE_FROM_PATTERN =
  /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(\.\d{1,9})?(Z|[+-]\d{2}:\d{2})$/;

export class PriceEffectiveFrom extends RequiredStringValueObject {
  private constructor(value: string) {
    super(value);
  }

  static fromValue(value: string): PriceEffectiveFrom {
    if (!EFFECTIVE_FROM_PATTERN.test(value)) {
      throw new InvalidPriceEffectiveFrom(value);
    }
    const instant = new Date(value);
    if (Number.isNaN(instant.getTime())) {
      throw new InvalidPriceEffectiveFrom(value);
    }
    return new PriceEffectiveFrom(instant.toISOString());
  }
}
