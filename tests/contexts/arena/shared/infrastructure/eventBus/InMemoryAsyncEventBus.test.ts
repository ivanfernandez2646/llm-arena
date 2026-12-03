import { describe, expect, it, vi } from 'vitest';
import { InMemoryAsyncEventBus } from '../../../../../../src/contexts/arena/shared/infrastructure/eventBus/inMemory/InMemoryAsyncEventBus';
import type { DomainEventSubscriber } from '../../../../../../src/contexts/arena/shared/domain/eventBus/DomainEventSubscriber';
import { DomainEvent } from '../../../../../../src/contexts/arena/shared/domain/eventBus/DomainEvent';
import { MotherCreator } from '../../../../../support/MotherCreator';

const EVENT_A = 'test.event.a';
const EVENT_B = 'test.event.b';

function event(name: string, aggregateId: string = MotherCreator.uuid()): DomainEvent {
  return new DomainEvent(name, aggregateId, MotherCreator.isoInstant(), { value: MotherCreator.word() });
}

async function flush(): Promise<void> {
  for (let index = 0; index < 5; index += 1) {
    await new Promise((resolve) => setImmediate(resolve));
  }
}

describe('InMemoryAsyncEventBus', () => {
  it('delivers published events asynchronously to subscribers of that event name', async () => {
    const bus = new InMemoryAsyncEventBus();
    const received: DomainEvent[] = [];
    const subscriber: DomainEventSubscriber = {
      subscribedTo: () => [EVENT_A],
      on: (event) => {
        received.push(event);
      },
    };
    bus.subscribe(subscriber);

    const published = event(EVENT_A);
    await bus.publish([published]);

    expect(received).toEqual([]);
    await flush();
    expect(received).toEqual([published]);
  });

  it('does not deliver events the subscriber is not subscribed to', async () => {
    const bus = new InMemoryAsyncEventBus();
    const received: DomainEvent[] = [];
    bus.subscribe({ subscribedTo: () => [EVENT_A], on: (event) => void received.push(event) });

    await bus.publish([event(EVENT_B)]);
    await flush();

    expect(received).toEqual([]);
  });

  it('isolates a failing subscriber and still delivers to the others', async () => {
    const logger = { error: vi.fn() };
    const bus = new InMemoryAsyncEventBus(logger);
    const received: DomainEvent[] = [];
    bus.subscribe({
      subscribedTo: () => [EVENT_A],
      on: () => {
        throw new Error('subscriber exploded');
      },
    });
    bus.subscribe({
      subscribedTo: () => [EVENT_A],
      on: (event) => {
        received.push(event);
      },
    });

    const published = event(EVENT_A);
    await bus.publish([published]);
    await flush();

    expect(received).toEqual([published]);
    expect(logger.error).toHaveBeenCalledTimes(1);
    const logged = String(logger.error.mock.calls[0]?.[0]);
    expect(logged).toContain('subscriber exploded');
  });

  it('never rejects the publisher when a subscriber fails', async () => {
    const bus = new InMemoryAsyncEventBus();
    bus.subscribe({
      subscribedTo: () => [EVENT_A],
      on: () => Promise.reject(new Error('async subscriber failure')),
    });

    await expect(bus.publish([event(EVENT_A)])).resolves.toBeUndefined();
    await flush();
  });

  it('keeps publication order for multiple events', async () => {
    const bus = new InMemoryAsyncEventBus();
    const received: string[] = [];
    bus.subscribe({
      subscribedTo: () => [EVENT_A],
      on: (event) => {
        received.push(event.aggregateId);
      },
    });

    const first = event(EVENT_A, MotherCreator.uuid());
    const second = event(EVENT_A, MotherCreator.uuid());
    await bus.publish([first, second]);
    await flush();

    expect(received).toEqual([first.aggregateId, second.aggregateId]);
  });
});
