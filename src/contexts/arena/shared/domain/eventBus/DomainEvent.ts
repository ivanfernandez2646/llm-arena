export class DomainEvent {
  constructor(
    readonly eventName: string,
    readonly aggregateId: string,
    readonly occurredOn: string,
    readonly payload: object,
  ) {}
}
