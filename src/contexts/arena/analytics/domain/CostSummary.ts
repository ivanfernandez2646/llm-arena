import Decimal from 'decimal.js-light';
import type { AnalyticsSample } from './AnalyticsSample';

export interface CostSummaryPrimitives {
  knownCount: number;
  unavailableCount: number;
  total: string | null;
  meanPerSuccessfulResult: string | null;
  successfulKnownCount: number;
}

Decimal.set({ precision: 64 });

export class CostSummary {
  private constructor(private readonly primitives: CostSummaryPrimitives) {}

  static calculate(samples: AnalyticsSample[]): CostSummary {
    const primitives = samples.map((sample) => sample.toPrimitives());
    const knownCosts = primitives
      .filter((sample) => sample.costState === 'calculated' && sample.estimatedCostUsd !== null)
      .map((sample) => new Decimal(sample.estimatedCostUsd!));
    const successfulKnownCosts = primitives
      .filter(
        (sample) =>
          sample.status === 'succeeded' && sample.costState === 'calculated' && sample.estimatedCostUsd !== null,
      )
      .map((sample) => new Decimal(sample.estimatedCostUsd!));
    const unavailableCount = primitives.filter((sample) => sample.costState === 'unavailable').length;
    const successfulKnownCount = successfulKnownCosts.length;
    return new CostSummary({
      knownCount: knownCosts.length,
      unavailableCount,
      total: knownCosts.length === 0 ? null : canonicalize(sum(knownCosts)),
      meanPerSuccessfulResult:
        successfulKnownCount === 0 ? null : canonicalize(sum(successfulKnownCosts).dividedBy(successfulKnownCount)),
      successfulKnownCount,
    });
  }

  toPrimitives(): CostSummaryPrimitives {
    return { ...this.primitives };
  }
}

function sum(values: Decimal[]): Decimal {
  return values.reduce((total, value) => total.plus(value), new Decimal(0));
}

function canonicalize(value: Decimal): string {
  let canonical = value.toFixed();
  if (canonical.includes('.')) {
    canonical = canonical.replace(/0+$/, '').replace(/\.$/, '');
  }
  return canonical === '' || canonical === '-0' ? '0' : canonical;
}
