import Decimal from 'decimal.js-light';
import { CostValue } from '../../shared/domain/CostValue';

export interface CostCalculationRequest {
  inputRate: string | null;
  outputRate: string | null;
  inputTokens: number | null;
  outputTokens: number | null;
  usageReported: boolean;
}

// decimal.js-light rounds arithmetic results to its configured precision
// (significant digits); the calculation must stay exact for every representable
// rate/usage combination, so the working precision is raised far above any input size.
Decimal.set({ precision: 64 });

const MILLION = '1000000';
const PER_TOKEN = '0.000001';

export class CostCalculator {
  static calculate(request: CostCalculationRequest): CostValue {
    if (request.inputRate === null || request.outputRate === null) {
      return CostValue.unavailable('missing_price');
    }
    if (!request.usageReported) {
      return CostValue.unavailable('no_usage');
    }
    if (request.inputTokens === null || request.outputTokens === null) {
      return CostValue.unavailable('missing_usage');
    }
    const inputCost = new Decimal(request.inputTokens).times(request.inputRate).times(PER_TOKEN);
    const outputCost = new Decimal(request.outputTokens).times(request.outputRate).times(PER_TOKEN);
    const total = inputCost.plus(outputCost);
    return CostValue.calculated(canonicalize(total));
  }
}

function canonicalize(value: Decimal): string {
  let canonical = value.toFixed();
  if (canonical.includes('.')) {
    canonical = canonical.replace(/0+$/, '').replace(/\.$/, '');
  }
  return canonical === '' || canonical === '-0' ? '0' : canonical;
}
