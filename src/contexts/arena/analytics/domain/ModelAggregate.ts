import { CostSummary } from './CostSummary';
import type { CostSummaryPrimitives } from './CostSummary';
import { EmptyModelAggregate } from './EmptyModelAggregate';
import { PerformanceSummary } from './PerformanceSummary';
import type { PerformanceSummaryPrimitives } from './PerformanceSummary';
import { ReliabilitySummary } from './ReliabilitySummary';
import type { ReliabilitySummaryPrimitives } from './ReliabilitySummary';
import { UsageSummary } from './UsageSummary';
import type { UsageSummaryPrimitives } from './UsageSummary';
import type { AnalyticsSample } from './AnalyticsSample';

export interface ModelPerformancePrimitives {
  ttft: PerformanceSummaryPrimitives | null;
  totalTime: PerformanceSummaryPrimitives | null;
  generationTps: PerformanceSummaryPrimitives | null;
}

export interface ModelAggregatePrimitives {
  modelId: string;
  providerId: string | null;
  providerName: string;
  modelDisplayName: string;
  reliability: ReliabilitySummaryPrimitives;
  performance: ModelPerformancePrimitives | null;
  usage: UsageSummaryPrimitives;
  cost: CostSummaryPrimitives;
}

export class ModelAggregate {
  private constructor(
    private readonly reliability: ReliabilitySummary,
    private readonly performance: ModelPerformancePrimitives | null,
    private readonly usage: UsageSummary,
    private readonly cost: CostSummary,
    private readonly identity: { modelId: string; providerId: string | null; providerName: string; modelDisplayName: string },
  ) {}

  static calculate(samples: AnalyticsSample[]): ModelAggregate {
    const [first] = samples;
    if (first === undefined) {
      throw new EmptyModelAggregate();
    }
    const identity = {
      modelId: first.toPrimitives().modelId as string,
      providerId: first.toPrimitives().providerId,
      providerName: first.toPrimitives().providerNameSnapshot,
      modelDisplayName: first.toPrimitives().modelDisplayNameSnapshot,
    };
    const successful = samples.filter((sample) => sample.status === 'succeeded');
    const performance =
      successful.length === 0
        ? null
        : {
            ttft: PerformanceSummary.calculate(readKnown(successful, 'ttftMs'), successful.length).toPrimitives(),
            totalTime: PerformanceSummary.calculate(readKnown(successful, 'totalMs'), successful.length).toPrimitives(),
            generationTps: PerformanceSummary.calculate(
              readKnown(successful, 'generationTps'),
              successful.length,
            ).toPrimitives(),
          };
    return new ModelAggregate(
      ReliabilitySummary.calculate(samples),
      performance,
      UsageSummary.calculate(samples),
      CostSummary.calculate(samples),
      identity,
    );
  }

  get modelDisplayName(): string {
    return this.identity.modelDisplayName;
  }

  get providerName(): string {
    return this.identity.providerName;
  }

  get modelId(): string {
    return this.identity.modelId;
  }

  toPrimitives(): ModelAggregatePrimitives {
    return {
      modelId: this.identity.modelId,
      providerId: this.identity.providerId,
      providerName: this.identity.providerName,
      modelDisplayName: this.identity.modelDisplayName,
      reliability: this.reliability.toPrimitives(),
      performance: this.performance,
      usage: this.usage.toPrimitives(),
      cost: this.cost.toPrimitives(),
    };
  }
}

function readKnown(samples: AnalyticsSample[], metric: 'ttftMs' | 'totalMs' | 'generationTps'): number[] {
  const values: number[] = [];
  for (const sample of samples) {
    const primitives = sample.toPrimitives();
    if (metric === 'generationTps') {
      if (primitives.generationTps === null) {
        continue;
      }
      const parsed = Number.parseFloat(primitives.generationTps);
      if (!Number.isNaN(parsed)) {
        values.push(parsed);
      }
      continue;
    }
    const raw = metric === 'ttftMs' ? primitives.ttftMs : primitives.totalMs;
    if (raw === null) {
      continue;
    }
    values.push(raw);
  }
  return values;
}
