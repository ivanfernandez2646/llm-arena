import type { UuidGenerator } from '../UuidGenerator';

export class UuidGeneratorMock implements UuidGenerator {
  private index = 0;

  constructor(private readonly uuids: string[] = []) {}

  generate(): string {
    const uuid = this.uuids[this.index] ?? crypto.randomUUID();
    this.index += 1;
    return uuid;
  }
}
