import { InvalidArgumentError } from '../../shared/domain/InvalidArgumentError';

export const BENCHMARK_STATUSES = [
  'running',
  'succeeded',
  'partial_failure',
  'failed',
  'interrupted',
] as const;
export type BenchmarkStatusValue = (typeof BENCHMARK_STATUSES)[number];

export class BenchmarkStatus {
  private constructor(readonly value: BenchmarkStatusValue) {}

  static fromValue(value: string): BenchmarkStatus {
    if (!BENCHMARK_STATUSES.includes(value as BenchmarkStatusValue)) {
      throw new InvalidArgumentError(`"${value}" is not a valid benchmark status`);
    }
    return new BenchmarkStatus(value as BenchmarkStatusValue);
  }

  static running(): BenchmarkStatus {
    return new BenchmarkStatus('running');
  }

  static succeeded(): BenchmarkStatus {
    return new BenchmarkStatus('succeeded');
  }

  static failed(): BenchmarkStatus {
    return new BenchmarkStatus('failed');
  }

  static partialFailure(): BenchmarkStatus {
    return new BenchmarkStatus('partial_failure');
  }

  static interrupted(): BenchmarkStatus {
    return new BenchmarkStatus('interrupted');
  }
}
