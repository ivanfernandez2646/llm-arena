import { describe, expect, it } from 'vitest';
import { MetricsCalculator } from '../../../../../src/contexts/arena/benchmarking/domain/MetricsCalculator';

describe('MetricsCalculator.calculateTtft', () => {
  it('rounds tFirst - t0 in milliseconds', () => {
    expect(MetricsCalculator.calculateTtft(1000.2, 1150.7)).toBe(151);
    expect(MetricsCalculator.calculateTtft(0, 1)).toBe(1);
    expect(MetricsCalculator.calculateTtft(500, 500)).toBe(0);
  });

  it('is unavailable when no generated text arrived', () => {
    expect(MetricsCalculator.calculateTtft(1000, null)).toBeNull();
  });
});

describe('MetricsCalculator.calculateTotalTime', () => {
  it('rounds tEnd - t0', () => {
    expect(MetricsCalculator.calculateTotalTime(0.4, 2500.6)).toBe(2500);
    expect(MetricsCalculator.calculateTotalTime(1000, 1000)).toBe(0);
  });

  it('never reads wall-clock timestamps', () => {
    expect(MetricsCalculator.calculateTotalTime(0, 42)).toBe(42);
  });
});

describe('MetricsCalculator.calculateGenerationThroughput', () => {
  it('computes output tokens over the generation interval in seconds', () => {
    expect(MetricsCalculator.calculateGenerationThroughput(1000, 5000, 200, true)).toBe(50);
    expect(MetricsCalculator.calculateGenerationThroughput(0, 1000, 10, true)).toBe(10);
  });

  it('is unavailable for unsuccessful results', () => {
    expect(MetricsCalculator.calculateGenerationThroughput(1000, 5000, 200, false)).toBeNull();
  });

  it('is unavailable without provider-reported output tokens', () => {
    expect(MetricsCalculator.calculateGenerationThroughput(1000, 5000, null, true)).toBeNull();
  });

  it('is unavailable for zero or negative generation intervals', () => {
    expect(MetricsCalculator.calculateGenerationThroughput(5000, 5000, 200, true)).toBeNull();
    expect(MetricsCalculator.calculateGenerationThroughput(5000, 1000, 200, true)).toBeNull();
  });

  it('is unaffected by wall-clock changes between readings', () => {
    const t0 = 10_000;
    const tEnd = 12_000;
    expect(MetricsCalculator.calculateTotalTime(t0, tEnd)).toBe(2000);
    expect(MetricsCalculator.calculateTotalTime(t0 + 1e9, tEnd + 1e9)).toBe(2000);
  });
});
