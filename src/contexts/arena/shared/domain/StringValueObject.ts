export abstract class StringValueObject {
  protected constructor(readonly value: string) {}

  toString(): string {
    return this.value;
  }

  equals(other: StringValueObject): boolean {
    return this.constructor === other.constructor && this.value === other.value;
  }
}
