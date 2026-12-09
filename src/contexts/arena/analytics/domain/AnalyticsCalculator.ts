import { ModelAggregate } from './ModelAggregate';
import type { AnalyticsSample } from './AnalyticsSample';

export interface AnalyticsOverallTotals {
  attempts: number;
  results: number;
}

export interface AnalyticsCalculation {
  overall: AnalyticsOverallTotals;
  models: ModelAggregate[];
}

export class AnalyticsCalculator {
  static calculate(samples: AnalyticsSample[]): AnalyticsCalculation {
    const grouped = new Map<string, AnalyticsSample[]>();
    for (const sample of samples) {
      const modelId = sample.modelId;
      if (modelId === null) {
        continue;
      }
      const group = grouped.get(modelId);
      if (group === undefined) {
        grouped.set(modelId, [sample]);
      } else {
        group.push(sample);
      }
    }
    const models = [...grouped.values()]
      .map((group) => ModelAggregate.calculate(group))
      .sort(compareModelAggregates);
    return {
      overall: { attempts: samples.length, results: samples.length },
      models,
    };
  }
}

function compareModelAggregates(left: ModelAggregate, right: ModelAggregate): number {
  return compareStrings(left.modelDisplayName, right.modelDisplayName)
    || compareStrings(left.providerName, right.providerName)
    || compareStrings(left.modelId, right.modelId);
}

function compareStrings(left: string, right: string): number {
  if (left < right) {
    return -1;
  }
  return left > right ? 1 : 0;
}
