import { InvalidArgumentError } from '../../shared/domain/InvalidArgumentError';

export const PROVIDER_COST_UNITS = ['usd', 'credits'] as const;
export type ProviderCostUnit = (typeof PROVIDER_COST_UNITS)[number];

const AMOUNT_PATTERN = /^(0|[1-9][0-9]*)(\.[0-9]+)?$/;

export class ProviderReportedCost {
  private constructor(
    readonly amount: string,
    readonly unit: ProviderCostUnit,
  ) {}

  static fromValue(amount: string, unit: string): ProviderReportedCost {
    if (!AMOUNT_PATTERN.test(amount)) {
      throw new InvalidArgumentError(`"${amount}" is not a valid provider-reported cost amount`);
    }
    if (unit !== 'usd' && unit !== 'credits') {
      throw new InvalidArgumentError(`"${unit}" is not a valid provider-reported cost unit`);
    }
    return new ProviderReportedCost(amount, unit);
  }

  toPrimitives(): { amount: string; unit: ProviderCostUnit } {
    return { amount: this.amount, unit: this.unit };
  }
}
