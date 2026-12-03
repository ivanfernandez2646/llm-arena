import { InvalidArgumentError } from '../../shared/domain/InvalidArgumentError';

export const RESULT_STATUSES = [
  'pending',
  'running',
  'streaming',
  'succeeded',
  'failed',
  'timed_out',
  'interrupted',
] as const;
export type ResultStatusValue = (typeof RESULT_STATUSES)[number];

const TERMINAL_STATUSES = new Set<ResultStatusValue>([
  'succeeded',
  'failed',
  'timed_out',
  'interrupted',
]);

export class ResultStatus {
  private constructor(readonly value: ResultStatusValue) {}

  static fromValue(value: string): ResultStatus {
    if (!RESULT_STATUSES.includes(value as ResultStatusValue)) {
      throw new InvalidArgumentError(`"${value}" is not a valid benchmark result status`);
    }
    return new ResultStatus(value as ResultStatusValue);
  }

  static pending(): ResultStatus {
    return new ResultStatus('pending');
  }

  static running(): ResultStatus {
    return new ResultStatus('running');
  }

  static streaming(): ResultStatus {
    return new ResultStatus('streaming');
  }

  isTerminal(): boolean {
    return TERMINAL_STATUSES.has(this.value);
  }
}
