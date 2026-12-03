import { InvalidArgumentError } from '../../shared/domain/InvalidArgumentError';

export class InvalidModelSelection extends InvalidArgumentError {
  constructor(reason: string) {
    super(`Invalid model selection: ${reason}`);
    this.name = 'InvalidModelSelection';
  }
}
