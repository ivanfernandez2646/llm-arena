import { describe, expect, it } from 'vitest';
import { CostEstimator } from '../../../../../src/contexts/arena/pricing/application/calculate/CostEstimator';

describe('CostEstimator', () => {
  it('wraps the CostCalculator with the same exact semantics', () => {
    const estimator = new CostEstimator();
    expect(
      estimator.execute({ inputRate: '0.5', outputRate: '1.5', inputTokens: 1000, outputTokens: 2000, usageReported: true }),
    ).toMatchObject({ amount: '0.0035', state: 'calculated' });
  });

  it('propagates every unavailable state unchanged', () => {
    const estimator = new CostEstimator();
    expect(
      estimator.execute({ inputRate: null, outputRate: null, inputTokens: 10, outputTokens: 10, usageReported: true }),
    ).toMatchObject({ state: 'unavailable', reason: 'missing_price' });
    expect(
      estimator.execute({ inputRate: '0.5', outputRate: '1.5', inputTokens: null, outputTokens: 10, usageReported: true }),
    ).toMatchObject({ state: 'unavailable', reason: 'missing_usage' });
    expect(
      estimator.execute({ inputRate: '0.5', outputRate: '1.5', inputTokens: null, outputTokens: null, usageReported: false }),
    ).toMatchObject({ state: 'unavailable', reason: 'no_usage' });
  });
});
