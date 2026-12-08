import type { DomainEvent } from '../../../shared/domain/eventBus/DomainEvent';
import type { DomainEventSubscriber } from '../../../shared/domain/eventBus/DomainEventSubscriber';
import { BenchmarkUpdatedDomainEvent } from '../../domain/BenchmarkUpdatedDomainEvent';
import { BenchmarkCompletedDomainEvent } from '../../domain/BenchmarkCompletedDomainEvent';
import { BenchmarkResultCompletedDomainEvent } from '../../domain/BenchmarkResultCompletedDomainEvent';
import { BenchmarkResultUpdatedDomainEvent } from '../../domain/BenchmarkResultUpdatedDomainEvent';
import { SseEventMapper } from './SseEventMapper';
import type { SseHub } from './SseHub';

export interface SsePublisherDependencies {
  hub: SseHub;
}

export class SsePublisher implements DomainEventSubscriber {
  constructor(private readonly dependencies: SsePublisherDependencies) {}

  subscribedTo(): string[] {
    return [
      BenchmarkResultUpdatedDomainEvent.EVENT_NAME,
      BenchmarkResultCompletedDomainEvent.EVENT_NAME,
      BenchmarkUpdatedDomainEvent.EVENT_NAME,
      BenchmarkCompletedDomainEvent.EVENT_NAME,
    ];
  }

  on(event: DomainEvent): void {
    const frame = SseEventMapper.fromDomainEvent(event);
    if (frame === null) {
      return;
    }
    this.dependencies.hub.broadcast(event.aggregateId, SseEventMapper.toWire(frame));
    if (event instanceof BenchmarkCompletedDomainEvent) {
      this.dependencies.hub.closeBenchmark(event.aggregateId);
    }
  }
}
