import type { DomainEvent } from './eventBus/DomainEvent';

export abstract class AggregateRoot<TId> {
  private readonly recordedEvents: DomainEvent[] = [];

  protected constructor(readonly id: TId) {}

  protected record(event: DomainEvent): void {
    this.recordedEvents.push(event);
  }

  pullDomainEvents(): DomainEvent[] {
    const pulled = [...this.recordedEvents];
    this.recordedEvents.length = 0;
    return pulled;
  }
}
