import { EventEmitter } from 'node:events';
import type { DomainEvent } from '../../../domain/eventBus/DomainEvent';
import type { DomainEventSubscriber } from '../../../domain/eventBus/DomainEventSubscriber';
import type { EventBus } from '../../../domain/eventBus/EventBus';

export interface EventBusLogger {
  error(message: string): void;
}

export class InMemoryAsyncEventBus implements EventBus {
  private readonly emitter = new EventEmitter();

  constructor(private readonly logger: EventBusLogger = console) {
    this.emitter.setMaxListeners(0);
  }

  subscribe(subscriber: DomainEventSubscriber): void {
    for (const eventName of subscriber.subscribedTo()) {
      this.emitter.on(eventName, (event: DomainEvent) => {
        // Delivery is deferred one macrotask past publication so a throwing
        // subscriber can never reject the publisher or delay its resolution;
        // persistence, not the event bus, stays the authority for state.
        setImmediate(() => {
          void Promise.resolve()
            .then(() => subscriber.on(event))
            .catch((error: unknown) => {
              this.logger.error(
                JSON.stringify({
                  level: 'error',
                  message: 'domain event subscriber failed',
                  event: event.eventName,
                  subscriber: subscriber.constructor.name,
                  reason: error instanceof Error ? error.message : String(error),
                }),
              );
            });
        });
      });
    }
  }

  async publish(events: DomainEvent[]): Promise<void> {
    await Promise.all(
      events.map(
        (event) =>
          new Promise<void>((resolve) => {
            setImmediate(() => {
              this.emitter.emit(event.eventName, event);
              resolve();
            });
          }),
      ),
    );
  }
}
