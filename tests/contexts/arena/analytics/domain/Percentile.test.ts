import { describe, expect, it } from 'vitest';
import { Percentile } from '../../../../../src/contexts/arena/analytics/domain/Percentile';

describe('Percentile.linearInterpolation', () => {
  it('returns null for an empty population', () => {
    expect(Percentile.linearInterpolation([], 0.5)).toBeNull();
  });

  it('returns the single value for a one-element population', () => {
    expect(Percentile.linearInterpolation([42], 0.5)).toBe(42);
    expect(Percentile.linearInterpolation([42], 0.95)).toBe(42);
  });

  it('sorts unsorted values before interpolating', () => {
    expect(Percentile.linearInterpolation([40, 10, 30, 20], 0.5)).toBe(25);
  });

  it('matches the hand-computed p50 and p95 of an even dataset', () => {
    expect(Percentile.linearInterpolation([10, 20, 30, 40], 0.5)).toBe(25);
    expect(Percentile.linearInterpolation([10, 20, 30, 40], 0.95)).toBeCloseTo(38.5, 10);
  });

  it('matches the hand-computed p50 and p95 of an odd dataset', () => {
    expect(Percentile.linearInterpolation([1, 2, 3, 4, 5], 0.5)).toBe(3);
    expect(Percentile.linearInterpolation([1, 2, 3, 4, 5], 0.95)).toBeCloseTo(4.8, 10);
  });

  it('interpolates with fractional ranks between the two closest values', () => {
    expect(Percentile.linearInterpolation([100, 200], 0.5)).toBe(150);
    expect(Percentile.linearInterpolation([100, 200], 0.95)).toBeCloseTo(195, 10);
  });

  it('does not mutate the input array', () => {
    const values = [30, 10, 20];
    Percentile.linearInterpolation(values, 0.5);
    expect(values).toEqual([30, 10, 20]);
  });
});
