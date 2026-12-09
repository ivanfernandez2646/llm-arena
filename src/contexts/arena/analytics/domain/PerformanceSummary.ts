import { Percentile } from './Percentile';

export interface PerformanceSummaryPrimitives {
  knownCount: number;
  missingCount: number;
  min: number | null;
  max: number | null;
  mean: number | null;
  p50: number | null;
  p95: number | null;
}

export class PerformanceSummary {
  private constructor(private readonly primitives: PerformanceSummaryPrimitives) {}

  static calculate(knownValues: number[], populationSize: number): PerformanceSummary {
    const knownCount = knownValues.length;
    const missingCount = populationSize - knownCount;
    if (knownCount === 0) {
      return new PerformanceSummary({
        knownCount: 0,
        missingCount,
        min: null,
        max: null,
        mean: null,
        p50: null,
        p95: null,
      });
    }
    const min = knownValues.reduce((smallest, value) => Math.min(smallest, value), knownValues[0]!);
    const max = knownValues.reduce((largest, value) => Math.max(largest, value), knownValues[0]!);
    const total = knownValues.reduce((sum, value) => sum + value, 0);
    return new PerformanceSummary({
      knownCount,
      missingCount,
      min,
      max,
      mean: total / knownCount,
      p50: Percentile.linearInterpolation(knownValues, 0.5),
      p95: Percentile.linearInterpolation(knownValues, 0.95),
    });
  }

  toPrimitives(): PerformanceSummaryPrimitives {
    return { ...this.primitives };
  }
}
