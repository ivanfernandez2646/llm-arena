import { InvalidArgumentError } from '../../shared/domain/InvalidArgumentError';

export class InvalidPriceEffectiveFrom extends InvalidArgumentError {
  constructor(value: string) {
    super(
      `"${value}" is not a valid ISO 8601 instant with an explicit timezone (UTC offset or Z)`,
    );
    this.name = 'InvalidPriceEffectiveFrom';
  }
}
