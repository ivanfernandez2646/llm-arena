import { describe, expect, it } from 'vitest';
import { SystemClock } from '../../../../../../src/contexts/arena/shared/infrastructure/clock/SystemClock';

describe('SystemClock', () => {
  it('returns an ISO 8601 UTC wall-clock instant', () => {
    const now = new SystemClock().nowIso();
    expect(now).toMatch(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(\.\d{3})?Z$/);
  });

  it('returns monotonic non-decreasing readings from performance.now()', () => {
    const clock = new SystemClock();
    let previous = clock.monotonicMs();
    expect(previous).toBeGreaterThanOrEqual(0);
    for (let index = 0; index < 20; index += 1) {
      const current = clock.monotonicMs();
      expect(current).toBeGreaterThanOrEqual(previous);
      previous = current;
    }
  });
});
