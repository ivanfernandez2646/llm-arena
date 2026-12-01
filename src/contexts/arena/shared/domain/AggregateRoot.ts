export abstract class AggregateRoot<TId> {
  protected constructor(readonly id: TId) {}
}
