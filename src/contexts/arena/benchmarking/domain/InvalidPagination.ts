import { InvalidArgumentError } from '../../shared/domain/InvalidArgumentError';

export class InvalidPagination extends InvalidArgumentError {
  readonly field: string;

  constructor(field: string, reason: string) {
    super(`Invalid pagination: ${reason}`);
    this.field = field;
    this.name = 'InvalidPagination';
  }
}
