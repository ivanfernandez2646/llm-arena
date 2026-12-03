import { InvalidArgumentError } from './InvalidArgumentError';

export const COST_STATES = ['calculated', 'unavailable'] as const;
export type CostState = (typeof COST_STATES)[number];

export const COST_UNAVAILABLE_REASONS = ['missing_price', 'missing_usage', 'no_usage'] as const;
export type CostUnavailableReason = (typeof COST_UNAVAILABLE_REASONS)[number];

const AMOUNT_PATTERN = /^(0|[1-9][0-9]*)(\.[0-9]+)?$/;

export interface CostValuePrimitives {
  amount: string | null;
  state: CostState;
  reason: CostUnavailableReason | null;
}

export class CostValue {
  private constructor(
    readonly state: CostState,
    readonly amount: string | null,
    readonly reason: CostUnavailableReason | null,
  ) {}

  static calculated(amount: string): CostValue {
    if (!AMOUNT_PATTERN.test(amount)) {
      throw new InvalidArgumentError(`"${amount}" is not a valid non-negative decimal cost amount`);
    }
    return new CostValue('calculated', amount, null);
  }

  static unavailable(reason: CostUnavailableReason): CostValue {
    return new CostValue('unavailable', null, reason);
  }

  static fromPrimitives(primitives: CostValuePrimitives): CostValue {
    if (primitives.state === 'unavailable') {
      if (primitives.reason === null) {
        throw new InvalidArgumentError('An unavailable cost must carry an unavailable reason');
      }
      return CostValue.unavailable(primitives.reason);
    }
    if (primitives.amount === null) {
      throw new InvalidArgumentError('A calculated cost must carry an amount');
    }
    return CostValue.calculated(primitives.amount);
  }

  toPrimitives(): CostValuePrimitives {
    return {
      amount: this.amount,
      state: this.state,
      reason: this.reason,
    };
  }
}
