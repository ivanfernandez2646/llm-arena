import { describe, expect, it } from 'vitest';
import { CostCalculator } from '../../../../../src/contexts/arena/pricing/domain/CostCalculator';

const RATES = { inputRate: '0.5', outputRate: '1.5' };

describe('CostCalculator', () => {
  it('applies the exact input-plus-output formula at one million tokens', () => {
    const cost = CostCalculator.calculate({ ...RATES, inputTokens: 1000, outputTokens: 2000, usageReported: true });
    // 1000 × 0.5 / 1e6 + 2000 × 1.5 / 1e6 = 0.0005 + 0.003 = 0.0035
    expect(cost.toPrimitives()).toEqual({ amount: '0.0035', state: 'calculated', reason: null });
  });

  it('keeps full precision for high-precision rates and never parses through Number', () => {
    const tinyRates = CostCalculator.calculate({
      inputRate: '0.000000000000000001',
      outputRate: '0.000000000000000002',
      inputTokens: 1,
      outputTokens: 1,
      usageReported: true,
    });
    // 1 × 1e-18 / 1e6 + 1 × 2e-18 / 1e6 = 1e-24 + 2e-24 = 3e-24
    expect(tinyRates.amount).toBe('0.000000000000000000000003');

    const eighteenDigitRates = CostCalculator.calculate({
      inputRate: '0.123456789012345678',
      outputRate: '0.987654321098765432',
      inputTokens: 3,
      outputTokens: 1,
      usageReported: true,
    });
    // 3 × 0.123456789012345678 / 1e6 + 1 × 0.987654321098765432 / 1e6
    expect(eighteenDigitRates.amount).toBe('0.000001358024688135802466');
  });

  it('returns a genuine calculated zero only when zero usage was genuinely reported', () => {
    const cost = CostCalculator.calculate({ ...RATES, inputTokens: 0, outputTokens: 0, usageReported: true });
    expect(cost.toPrimitives()).toEqual({ amount: '0', state: 'calculated', reason: null });
  });

  it('calculates zero with zero rates and non-zero usage', () => {
    const cost = CostCalculator.calculate({
      inputRate: '0',
      outputRate: '0',
      inputTokens: 1000,
      outputTokens: 2000,
      usageReported: true,
    });
    expect(cost.toPrimitives()).toEqual({ amount: '0', state: 'calculated', reason: null });
  });

  it('is unavailable with reason missing_price when no price snapshot exists', () => {
    for (const [inputRate, outputRate] of [
      [null, null],
      ['0.5', null],
      [null, '1.5'],
    ] as const) {
      const cost = CostCalculator.calculate({
        inputRate,
        outputRate,
        inputTokens: 10,
        outputTokens: 10,
        usageReported: true,
      });
      expect(cost.toPrimitives()).toEqual({ amount: null, state: 'unavailable', reason: 'missing_price' });
    }
  });

  it('is unavailable with reason missing_usage when a usage dimension is absent', () => {
    for (const [inputTokens, outputTokens] of [
      [null, 20],
      [10, null],
    ] as const) {
      const cost = CostCalculator.calculate({ ...RATES, inputTokens, outputTokens, usageReported: true });
      expect(cost.toPrimitives()).toEqual({ amount: null, state: 'unavailable', reason: 'missing_usage' });
    }
  });

  it('is unavailable with reason no_usage when the provider never reported usage', () => {
    const cost = CostCalculator.calculate({ ...RATES, inputTokens: null, outputTokens: null, usageReported: false });
    expect(cost.toPrimitives()).toEqual({ amount: null, state: 'unavailable', reason: 'no_usage' });
  });

  it('keeps cost unavailable when partial text exists but usage is absent', () => {
    const cost = CostCalculator.calculate({ ...RATES, inputTokens: null, outputTokens: null, usageReported: false });
    expect(cost.state).toBe('unavailable');
  });

  it('serializes the amount as an unrounded canonical decimal string', () => {
    const cost = CostCalculator.calculate({
      inputRate: '0.0000003',
      outputRate: '0.0000007',
      inputTokens: 7,
      outputTokens: 11,
      usageReported: true,
    });
    // 7 × 0.0000003 / 1e6 + 11 × 0.0000007 / 1e6 = 2.1e-12 + 7.7e-12 = 9.8e-12
    expect(cost.amount).toBe('0.0000000000098');
  });
});
