import { CostCalculator } from '../../domain/CostCalculator';
import type { CostValue } from '../../../shared/domain/CostValue';

export interface CostEstimationRequest {
  inputRate: string | null;
  outputRate: string | null;
  inputTokens: number | null;
  outputTokens: number | null;
  usageReported: boolean;
}

export class CostEstimator {
  execute(request: CostEstimationRequest): CostValue {
    return CostCalculator.calculate({
      inputRate: request.inputRate,
      outputRate: request.outputRate,
      inputTokens: request.inputTokens,
      outputTokens: request.outputTokens,
      usageReported: request.usageReported,
    });
  }
}
