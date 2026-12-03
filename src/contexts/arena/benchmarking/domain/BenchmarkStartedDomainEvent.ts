import { DomainEvent } from '../../shared/domain/eventBus/DomainEvent';

export interface BenchmarkStartedDomainEventPayload {
  benchmarkId: string;
  prompt: string;
  modelIds: string[];
  startedAt: string;
}

export class BenchmarkStartedDomainEvent extends DomainEvent {
  static readonly EVENT_NAME = 'benchmarking.benchmark.started';

  private constructor(
    readonly payload: BenchmarkStartedDomainEventPayload,
    occurredOn: string,
  ) {
    super(
      BenchmarkStartedDomainEvent.EVENT_NAME,
      payload.benchmarkId,
      occurredOn,
      { ...payload },
    );
  }

  static create(payload: BenchmarkStartedDomainEventPayload, occurredOn: string): BenchmarkStartedDomainEvent {
    return new BenchmarkStartedDomainEvent(payload, occurredOn);
  }
}
