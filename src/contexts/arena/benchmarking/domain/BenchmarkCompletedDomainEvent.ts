import { DomainEvent } from '../../shared/domain/eventBus/DomainEvent';
import type { BenchmarkStatusValue } from './BenchmarkStatus';

export interface BenchmarkCompletedDomainEventPayload {
  benchmarkId: string;
  status: BenchmarkStatusValue;
  finishedAt: string;
  revision: number;
}

export class BenchmarkCompletedDomainEvent extends DomainEvent {
  static readonly EVENT_NAME = 'benchmarking.benchmark.completed';

  private constructor(
    readonly payload: BenchmarkCompletedDomainEventPayload,
    occurredOn: string,
  ) {
    super(
      BenchmarkCompletedDomainEvent.EVENT_NAME,
      payload.benchmarkId,
      occurredOn,
      { ...payload },
    );
  }

  static create(
    payload: BenchmarkCompletedDomainEventPayload,
    occurredOn: string,
  ): BenchmarkCompletedDomainEvent {
    return new BenchmarkCompletedDomainEvent(payload, occurredOn);
  }
}
