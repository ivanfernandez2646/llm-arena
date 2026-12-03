import type { Clock } from '../../domain/Clock';

export class SystemClock implements Clock {
  nowIso(): string {
    return new Date().toISOString();
  }

  monotonicMs(): number {
    return performance.now();
  }
}
