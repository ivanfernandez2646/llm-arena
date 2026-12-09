import { InvalidArgumentError } from '../../shared/domain/InvalidArgumentError';

export class EmptyModelAggregate extends InvalidArgumentError {
  constructor() {
    super('A model aggregate requires at least one sample');
    this.name = 'EmptyModelAggregate';
  }
}
