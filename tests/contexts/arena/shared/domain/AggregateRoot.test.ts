import { describe, expect, it } from 'vitest';
import { AggregateRoot } from '../../../../../src/contexts/arena/shared/domain/AggregateRoot';
import { DomainEvent } from '../../../../../src/contexts/arena/shared/domain/eventBus/DomainEvent';
import { MotherCreator } from '../../../../support/MotherCreator';

class TestAggregate extends AggregateRoot<string> {
  static withId(id: string): TestAggregate {
    return new TestAggregate(id);
  }

  recordEvent(name: string): void {
    this.record(new DomainEvent(name, this.id, MotherCreator.isoInstant(), {}));
  }
}

describe('AggregateRoot', () => {
  it('pulls recorded domain events in order', () => {
    const aggregate = TestAggregate.withId(MotherCreator.uuid());
    aggregate.recordEvent('first');
    aggregate.recordEvent('second');

    const events = aggregate.pullDomainEvents();

    expect(events.map((event) => event.eventName)).toEqual(['first', 'second']);
    expect(events.every((event) => event.aggregateId === aggregate.id)).toBe(true);
  });

  it('empties the recorded events after pulling', () => {
    const aggregate = TestAggregate.withId(MotherCreator.uuid());
    aggregate.recordEvent('first');

    aggregate.pullDomainEvents();

    expect(aggregate.pullDomainEvents()).toEqual([]);
  });

  it('returns a copy, so mutating a pulled list does not affect the aggregate', () => {
    const aggregate = TestAggregate.withId(MotherCreator.uuid());
    aggregate.recordEvent('first');

    const events = aggregate.pullDomainEvents();
    events.pop();

    expect(aggregate.pullDomainEvents()).toHaveLength(0);
    aggregate.recordEvent('second');
    expect(aggregate.pullDomainEvents()).toHaveLength(1);
  });
});
