import { describe, expect, it } from 'vitest';
import { PriceEffectiveFrom } from '../../../../../src/contexts/arena/pricing/domain/PriceEffectiveFrom';
import { InvalidPriceEffectiveFrom } from '../../../../../src/contexts/arena/pricing/domain/InvalidPriceEffectiveFrom';

describe('PriceEffectiveFrom', () => {
  it('normalizes an explicit offset to UTC with millisecond precision', () => {
    expect(PriceEffectiveFrom.fromValue('2026-12-01T10:00:00+01:00').value).toBe(
      '2026-12-01T09:00:00.000Z',
    );
  });

  it('keeps UTC designator input and adds millisecond precision', () => {
    expect(PriceEffectiveFrom.fromValue('2026-12-01T09:00:00Z').value).toBe(
      '2026-12-01T09:00:00.000Z',
    );
  });

  it('rejects a missing timezone', () => {
    expect(() => PriceEffectiveFrom.fromValue('2026-12-01T10:00:00')).toThrow(
      InvalidPriceEffectiveFrom,
    );
  });

  it('rejects date-only and malformed input', () => {
    for (const invalid of ['2026-12-01', '2026-13-01T10:00:00Z', 'not-a-date', '']) {
      expect(() => PriceEffectiveFrom.fromValue(invalid), `expected rejection: "${invalid}"`).toThrow(
        InvalidPriceEffectiveFrom,
      );
    }
  });
});
