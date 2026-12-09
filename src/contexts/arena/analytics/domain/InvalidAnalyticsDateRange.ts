import { InvalidArgumentError } from '../../shared/domain/InvalidArgumentError';

export class InvalidAnalyticsDateRange extends InvalidArgumentError {
  constructor(message: string) {
    super(message);
    this.name = 'InvalidAnalyticsDateRange';
  }
}
