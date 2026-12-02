import type { Clock } from '../Clock';

export class ClockMock implements Clock {
  constructor(private readonly iso: string) {}

  nowIso(): string {
    return this.iso;
  }
}
