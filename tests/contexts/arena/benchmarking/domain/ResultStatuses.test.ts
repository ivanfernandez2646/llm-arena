import { describe, expect, it } from 'vitest';
import { BenchmarkStatus, BENCHMARK_STATUSES } from '../../../../../src/contexts/arena/benchmarking/domain/BenchmarkStatus';
import { ResultStatus, RESULT_STATUSES } from '../../../../../src/contexts/arena/benchmarking/domain/ResultStatus';
import { ErrorCategory, ERROR_CATEGORIES } from '../../../../../src/contexts/arena/benchmarking/domain/ErrorCategory';
import { InvalidArgumentError } from '../../../../../src/contexts/arena/shared/domain/InvalidArgumentError';

describe('BenchmarkStatus', () => {
  it('accepts exactly the five aggregate states', () => {
    for (const value of BENCHMARK_STATUSES) {
      expect(BenchmarkStatus.fromValue(value).value).toBe(value);
    }
    expect(BENCHMARK_STATUSES).toEqual([
      'running',
      'succeeded',
      'partial_failure',
      'failed',
      'interrupted',
    ]);
  });

  it('rejects unknown states', () => {
    expect(() => BenchmarkStatus.fromValue('pending')).toThrow(InvalidArgumentError);
    expect(() => BenchmarkStatus.fromValue('')).toThrow(InvalidArgumentError);
  });
});

describe('ResultStatus', () => {
  it('accepts exactly the seven result states', () => {
    for (const value of RESULT_STATUSES) {
      expect(ResultStatus.fromValue(value).value).toBe(value);
    }
  });

  it('marks succeeded, failed, timed_out and interrupted as terminal', () => {
    for (const terminal of ['succeeded', 'failed', 'timed_out', 'interrupted']) {
      expect(ResultStatus.fromValue(terminal).isTerminal()).toBe(true);
    }
    for (const nonTerminal of ['pending', 'running', 'streaming']) {
      expect(ResultStatus.fromValue(nonTerminal).isTerminal()).toBe(false);
    }
  });

  it('rejects unknown states', () => {
    expect(() => ResultStatus.fromValue('completed')).toThrow(InvalidArgumentError);
  });
});

describe('ErrorCategory', () => {
  it('accepts exactly the nine stable categories', () => {
    for (const value of ERROR_CATEGORIES) {
      expect(ErrorCategory.fromValue(value).value).toBe(value);
    }
    expect(ERROR_CATEGORIES).toEqual([
      'configuration',
      'authentication',
      'rate_limit',
      'timeout',
      'network',
      'provider',
      'invalid_response',
      'interrupted',
      'unknown',
    ]);
  });

  it('rejects unknown categories', () => {
    expect(() => ErrorCategory.fromValue('server_error')).toThrow(InvalidArgumentError);
  });
});
