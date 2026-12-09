import type { Clock } from '../../../shared/domain/Clock';
import type { DomainEvent } from '../../../shared/domain/eventBus/DomainEvent';
import type { DomainEventSubscriber } from '../../../shared/domain/eventBus/DomainEventSubscriber';
import { BenchmarkResultCompletedDomainEvent } from '../../../benchmarking/domain/BenchmarkResultCompletedDomainEvent';
import { AnalyticsSample } from '../../domain/AnalyticsSample';
import type { AnalyticsSamplePrimitives, AnalyticsSampleStatus } from '../../domain/AnalyticsSample';
import type { AnalyticsSampleRepository } from '../../domain/AnalyticsSampleRepository';

const TERMINAL_SAMPLE_STATUSES = new Set<AnalyticsSamplePrimitives['status']>([
  'succeeded',
  'failed',
  'timed_out',
  'interrupted',
]);

export interface ProjectionLogger {
  error(message: string): void;
}

export interface ResultSampleProjectorDependencies {
  repository: AnalyticsSampleRepository;
  clock: Clock;
  logger?: ProjectionLogger;
}

export class ResultSampleProjector implements DomainEventSubscriber {
  private readonly repository: AnalyticsSampleRepository;
  private readonly clock: Clock;
  private readonly logger: ProjectionLogger;

  constructor(dependencies: ResultSampleProjectorDependencies) {
    this.repository = dependencies.repository;
    this.clock = dependencies.clock;
    this.logger = dependencies.logger ?? console;
  }

  subscribedTo(): string[] {
    return [BenchmarkResultCompletedDomainEvent.EVENT_NAME];
  }

  async on(event: DomainEvent): Promise<void> {
    try {
      const payload = this.narrow(event);
      if (payload === null || !TERMINAL_SAMPLE_STATUSES.has(payload.status as AnalyticsSampleStatus)) {
        return;
      }
      await this.repository.upsert(this.toSample(payload));
    } catch (error) {
      this.logger.error(
        JSON.stringify({
          level: 'error',
          message: 'analytics sample projection failed',
          event: event.eventName,
          resultId: this.readResultId(event),
          reason: error instanceof Error ? error.message : String(error),
        }),
      );
    }
  }

  private narrow(event: DomainEvent): BenchmarkResultCompletedDomainEvent['payload'] | null {
    if (!(event instanceof BenchmarkResultCompletedDomainEvent)) {
      return null;
    }
    return event.payload;
  }

  private readResultId(event: DomainEvent): string | null {
    const payload = event.payload as { resultId?: unknown };
    return typeof payload.resultId === 'string' ? payload.resultId : null;
  }

  private toSample(payload: BenchmarkResultCompletedDomainEvent['payload']): AnalyticsSample {
    const primitives: AnalyticsSamplePrimitives = {
      resultId: payload.resultId,
      benchmarkId: payload.benchmarkId,
      benchmarkStartedAt: payload.benchmarkStartedAt,
      modelId: payload.modelId,
      providerId: payload.providerId,
      providerNameSnapshot: payload.providerNameSnapshot,
      modelDisplayNameSnapshot: payload.modelDisplayNameSnapshot,
      status: payload.status as AnalyticsSampleStatus,
      errorCategory: payload.errorCategory,
      ttftMs: payload.ttftMs,
      totalMs: payload.totalMs,
      generationTps: payload.generationTps,
      inputTokens: payload.inputTokens,
      outputTokens: payload.outputTokens,
      estimatedCostUsd: payload.estimatedCost.amount,
      costState: payload.estimatedCost.state,
      sourceRevision: payload.revision,
      projectedAt: this.clock.nowIso(),
    };
    return AnalyticsSample.fromPrimitives(primitives);
  }
}
