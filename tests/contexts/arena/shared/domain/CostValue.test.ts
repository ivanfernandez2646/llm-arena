import { describe, expect, it } from 'vitest';
import { CostValue } from '../../../../../src/contexts/arena/shared/domain/CostValue';
import { InvalidArgumentError } from '../../../../../src/contexts/arena/shared/domain/InvalidArgumentError';

describe('CostValue', () => {
  it('carries a calculated amount with state calculated and no reason', () => {
    const cost = CostValue.calculated('0.0000048');

    expect(cost.toPrimitives()).toEqual({
      amount: '0.0000048',
      state: 'calculated',
      reason: null,
    });
  });

  it('carries an unavailable state with its reason and no amount', () => {
    for (const reason of ['missing_price', 'missing_usage', 'no_usage'] as const) {
      const cost = CostValue.unavailable(reason);
      expect(cost.toPrimitives()).toEqual({
        amount: null,
        state: 'unavailable',
        reason,
      });
    }
  });

  it('round-trips through primitives in both directions', () => {
    const calculated = CostValue.calculated('0.25').toPrimitives();
    expect(CostValue.fromPrimitives(calculated).toPrimitives()).toEqual(calculated);

    const unavailable = CostValue.unavailable('missing_usage').toPrimitives();
    expect(CostValue.fromPrimitives(unavailable).toPrimitives()).toEqual(unavailable);
  });

  it('rejects malformed calculated amounts', () => {
    for (const invalid of ['-1', '1e-6', ' 1 ', '1.2.3', 'abc', '', 'NaN']) {
      expect(() => CostValue.calculated(invalid)).toThrow(InvalidArgumentError);
    }
  });

  it('rejects a calculated cost without an amount and an unavailable cost without a reason', () => {
    expect(() => CostValue.fromPrimitives({ amount: null, state: 'calculated', reason: null })).toThrow(
      InvalidArgumentError,
    );
    expect(() => CostValue.fromPrimitives({ amount: null, state: 'unavailable', reason: null })).toThrow(
      InvalidArgumentError,
    );
  });
});
