import { DomainEvent } from '../../shared/domain/eventBus/DomainEvent';
import type { BenchmarkStatusValue } from './BenchmarkStatus';

export interface BenchmarkUpdatedDomainEventPayload {
  benchmarkId: string;
  status: BenchmarkStatusValue;
  finishedAt: string | null;
  revision: number;
}

export class BenchmarkUpdatedDomainEvent extends DomainEvent {
  static readonly EVENT_NAME = 'benchmarking.benchmark.updated';

  private constructor(
    readonly payload: BenchmarkUpdatedDomainEventPayload,
    occurredOn: string,
  ) {
    super(
      BenchmarkUpdatedDomainEvent.EVENT_NAME,
      payload.benchmarkId,
      occurredOn,
      { ...payload },
    );
  }

  static create(
    payload: BenchmarkUpdatedDomainEventPayload,
    occurredOn: string,
  ): BenchmarkUpdatedDomainEvent {
    return new BenchmarkUpdatedDomainEvent(payload, occurredOn);
  }
}
