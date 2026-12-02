import { InvalidArgumentError } from '../../shared/domain/InvalidArgumentError';

export class InvalidPriceRate extends InvalidArgumentError {
  constructor(value: string) {
    super(`"${value}" is not a valid non-negative decimal price rate`);
    this.name = 'InvalidPriceRate';
  }
}
