import type { Clock } from '../../../shared/domain/Clock';
import type { TerminalBenchmarkSample } from '../../../benchmarking/domain/TerminalBenchmarkSample';
import type { TerminalBenchmarkSamplesFinder } from '../../../benchmarking/application/find/TerminalBenchmarkSamplesFinder';
import { AnalyticsSample } from '../../domain/AnalyticsSample';
import type { AnalyticsSamplePrimitives } from '../../domain/AnalyticsSample';
import type { AnalyticsSampleRepository } from '../../domain/AnalyticsSampleRepository';

export interface RebuildLogger {
  info(message: string): void;
  error(message: string): void;
}

export interface AnalyticsProjectionRebuilderDependencies {
  finder: TerminalBenchmarkSamplesFinder;
  repository: AnalyticsSampleRepository;
  clock: Clock;
  logger?: RebuildLogger;
}

export class AnalyticsProjectionRebuilder {
  private readonly finder: TerminalBenchmarkSamplesFinder;
  private readonly repository: AnalyticsSampleRepository;
  private readonly clock: Clock;
  private readonly logger: RebuildLogger;

  constructor(dependencies: AnalyticsProjectionRebuilderDependencies) {
    this.finder = dependencies.finder;
    this.repository = dependencies.repository;
    this.clock = dependencies.clock;
    this.logger = dependencies.logger ?? console;
  }

  async execute(): Promise<void> {
    try {
      const samples = await this.finder.execute();
      if (samples.length === 0) {
        return;
      }
      const projectedAt = this.clock.nowIso();
      await this.repository.upsertMany(samples.map((sample) => this.toSample(sample, projectedAt)));
      this.logger.info(
        JSON.stringify({
          level: 'info',
          message: 'analytics projection rebuilt',
          samples: samples.length,
        }),
      );
    } catch (error) {
      this.logger.error(
        JSON.stringify({
          level: 'error',
          message: 'analytics projection rebuild failed',
          reason: error instanceof Error ? error.message : String(error),
        }),
      );
    }
  }

  private toSample(sample: TerminalBenchmarkSample, projectedAt: string): AnalyticsSample {
    const primitives = sample.toPrimitives();
    const projection: AnalyticsSamplePrimitives = {
      resultId: primitives.resultId,
      benchmarkId: primitives.benchmarkId,
      benchmarkStartedAt: primitives.benchmarkStartedAt,
      modelId: primitives.modelId,
      providerId: primitives.providerId,
      providerNameSnapshot: primitives.providerNameSnapshot,
      modelDisplayNameSnapshot: primitives.modelDisplayNameSnapshot,
      status: primitives.status,
      errorCategory: primitives.errorCategory,
      ttftMs: primitives.ttftMs,
      totalMs: primitives.totalMs,
      generationTps: primitives.generationTps,
      inputTokens: primitives.inputTokens,
      outputTokens: primitives.outputTokens,
      estimatedCostUsd: primitives.estimatedCostUsd,
      costState: primitives.costState,
      sourceRevision: primitives.revision,
      projectedAt,
    };
    return AnalyticsSample.fromPrimitives(projection);
  }
}
