import type { DomainEvent } from '../../../shared/domain/eventBus/DomainEvent';
import type { DomainEventSubscriber } from '../../../shared/domain/eventBus/DomainEventSubscriber';
import { BenchmarkResultCompletedDomainEvent, type BenchmarkResultCompletedDomainEventPayload } from '../../domain/BenchmarkResultCompletedDomainEvent';
import { BenchmarkStartedDomainEvent, type BenchmarkStartedDomainEventPayload } from '../../domain/BenchmarkStartedDomainEvent';

export interface BenchmarkProgressLoggerSink {
  log(line: string): void;
}

export class BenchmarkProgressLogger implements DomainEventSubscriber {
  constructor(private readonly sink: BenchmarkProgressLoggerSink = console) {}

  subscribedTo(): string[] {
    return [
      BenchmarkStartedDomainEvent.EVENT_NAME,
      BenchmarkResultCompletedDomainEvent.EVENT_NAME,
    ];
  }

  on(event: DomainEvent): void {
    if (event instanceof BenchmarkStartedDomainEvent) {
      const payload = event.payload as BenchmarkStartedDomainEventPayload;
      this.sink.log(
        JSON.stringify({
          level: 'info',
          message: 'benchmark started',
          benchmarkId: payload.benchmarkId,
          modelIds: payload.modelIds,
          startedAt: payload.startedAt,
        }),
      );
      return;
    }
    if (event instanceof BenchmarkResultCompletedDomainEvent) {
      const payload = event.payload as BenchmarkResultCompletedDomainEventPayload;
      this.sink.log(
        JSON.stringify({
          level: 'info',
          message: 'benchmark result completed',
          benchmarkId: payload.benchmarkId,
          resultId: payload.resultId,
          status: payload.status,
          errorCategory: payload.errorCategory,
          ttftMs: payload.ttftMs,
          totalMs: payload.totalMs,
          inputTokens: payload.inputTokens,
          outputTokens: payload.outputTokens,
          costState: payload.estimatedCost.state,
        }),
      );
    }
  }
}
