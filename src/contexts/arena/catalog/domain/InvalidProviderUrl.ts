import { InvalidArgumentError } from '../../shared/domain/InvalidArgumentError';

// Domain rule violation, so it maps to 422 like other invalid-argument errors.
export class InvalidProviderUrl extends InvalidArgumentError {
  constructor(message: string) {
    super(message);
    this.name = 'InvalidProviderUrl';
  }
}
