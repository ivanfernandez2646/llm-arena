import type { Clock } from '../Clock';

export class ClockMock implements Clock {
  private monotonic = 0;

  constructor(private readonly iso: string) {}

  nowIso(): string {
    return this.iso;
  }

  monotonicMs(): number {
    this.monotonic += 1;
    return this.monotonic;
  }
}
