import { InvalidArgumentError } from '../../shared/domain/InvalidArgumentError';

export const ERROR_CATEGORIES = [
  'configuration',
  'authentication',
  'rate_limit',
  'timeout',
  'network',
  'provider',
  'invalid_response',
  'interrupted',
  'unknown',
] as const;
export type ErrorCategoryValue = (typeof ERROR_CATEGORIES)[number];

export class ErrorCategory {
  private constructor(readonly value: ErrorCategoryValue) {}

  static fromValue(value: string): ErrorCategory {
    if (!ERROR_CATEGORIES.includes(value as ErrorCategoryValue)) {
      throw new InvalidArgumentError(`"${value}" is not a valid error category`);
    }
    return new ErrorCategory(value as ErrorCategoryValue);
  }

  static configuration(): ErrorCategory {
    return new ErrorCategory('configuration');
  }

  static authentication(): ErrorCategory {
    return new ErrorCategory('authentication');
  }

  static rateLimit(): ErrorCategory {
    return new ErrorCategory('rate_limit');
  }

  static timeout(): ErrorCategory {
    return new ErrorCategory('timeout');
  }

  static network(): ErrorCategory {
    return new ErrorCategory('network');
  }

  static provider(): ErrorCategory {
    return new ErrorCategory('provider');
  }

  static invalidResponse(): ErrorCategory {
    return new ErrorCategory('invalid_response');
  }

  static interrupted(): ErrorCategory {
    return new ErrorCategory('interrupted');
  }

  static unknown(): ErrorCategory {
    return new ErrorCategory('unknown');
  }
}
