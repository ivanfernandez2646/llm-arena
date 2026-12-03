import type { DomainEvent } from './DomainEvent';

export interface DomainEventSubscriber {
  subscribedTo(): string[];
  on(event: DomainEvent): Promise<void> | void;
}
