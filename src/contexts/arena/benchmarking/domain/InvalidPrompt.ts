import { InvalidArgumentError } from '../../shared/domain/InvalidArgumentError';

export class InvalidPrompt extends InvalidArgumentError {
  constructor(reason: string) {
    super(`Invalid prompt: ${reason}`);
    this.name = 'InvalidPrompt';
  }
}
