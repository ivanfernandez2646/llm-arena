import type { AnalyticsSample } from './AnalyticsSample';

export interface UsageDimensionPrimitives {
  total: number | null;
  knownCount: number;
  missingCount: number;
}

export interface UsageSummaryPrimitives {
  inputTokens: UsageDimensionPrimitives;
  outputTokens: UsageDimensionPrimitives;
}

export class UsageSummary {
  private constructor(private readonly primitives: UsageSummaryPrimitives) {}

  static calculate(samples: AnalyticsSample[]): UsageSummary {
    return new UsageSummary({
      inputTokens: dimension(samples, (sample) => sample.toPrimitives().inputTokens),
      outputTokens: dimension(samples, (sample) => sample.toPrimitives().outputTokens),
    });
  }

  toPrimitives(): UsageSummaryPrimitives {
    return {
      inputTokens: { ...this.primitives.inputTokens },
      outputTokens: { ...this.primitives.outputTokens },
    };
  }
}

function dimension(samples: AnalyticsSample[], read: (sample: AnalyticsSample) => number | null): UsageDimensionPrimitives {
  const known = samples
    .map(read)
    .filter((value): value is number => value !== null);
  return {
    total: known.length === 0 ? null : known.reduce((sum, value) => sum + value, 0),
    knownCount: known.length,
    missingCount: samples.length - known.length,
  };
}
