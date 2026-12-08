import { describe, expect, it } from 'vitest';
import {
  benchmarkStatusVisuals,
  errorCategoryLabels,
  resultStatusVisuals,
} from '../../../src/ui/components/statusVisuals';
import type {
  BenchmarkStatus,
  ErrorCategory,
  ResultStatus,
} from '../../../src/ui/domain/types';

const RESULT_STATUSES: ResultStatus[] = [
  'queued',
  'running',
  'streaming',
  'succeeded',
  'failed',
  'timed_out',
  'interrupted',
];
const BENCHMARK_STATUSES: BenchmarkStatus[] = ['running', 'succeeded', 'partial', 'failed', 'interrupted'];
const ERROR_CATEGORIES: ErrorCategory[] = ['auth', 'rate_limit', 'timeout', 'network', 'provider', 'interrupted'];

describe('status visuals', () => {
  it('gives every result status a non-empty label, icon and tone', () => {
    for (const status of RESULT_STATUSES) {
      const visual = resultStatusVisuals[status];
      expect(visual, `result status ${status} has a visual`).toBeTruthy();
      expect(visual.label.trim().length).toBeGreaterThan(0);
      expect(visual.icon.trim().length).toBeGreaterThan(0);
      expect(visual.toneClassName.trim().length).toBeGreaterThan(0);
    }
  });

  it('gives every benchmark status a non-empty visual', () => {
    for (const status of BENCHMARK_STATUSES) {
      const visual = benchmarkStatusVisuals[status];
      expect(visual, `benchmark status ${status} has a visual`).toBeTruthy();
      expect(visual.label.trim().length).toBeGreaterThan(0);
      expect(visual.toneClassName.trim().length).toBeGreaterThan(0);
    }
  });

  it('labels error categories with human text, never the raw category', () => {
    for (const category of ERROR_CATEGORIES) {
      const label = errorCategoryLabels[category];
      expect(label, `error category ${category} has a label`).toBeTruthy();
      expect(label).not.toBe(category);
      expect(label.trim().length).toBeGreaterThan(0);
    }
  });
});
