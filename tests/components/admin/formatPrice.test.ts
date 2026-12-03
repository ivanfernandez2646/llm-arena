import { describe, expect, it } from 'vitest';
import { formatUsdRate, formatUtcMinuteForInput, formatInstant } from '../../../src/components/admin/formatPrice';

describe('formatUsdRate', () => {
  it('formats ordinary values with up to six decimal places without trailing zeros', () => {
    expect(formatUsdRate('1.5')).toBe('$1.5');
    expect(formatUsdRate('12.5')).toBe('$12.5');
    expect(formatUsdRate('0.123456789')).toBe('$0.123457');
  });

  it('keeps zero exact instead of rounding unknown values', () => {
    expect(formatUsdRate('0')).toBe('$0');
  });

  it('uses an explicit less-than representation below the smallest displayed unit', () => {
    expect(formatUsdRate('0.000001')).toBe('$0.000001');
    expect(formatUsdRate('0.0000001')).toBe('<$0.000001');
  });

  it('accepts canonical decimal strings only, without Number round-trips', () => {
    expect(formatUsdRate('123.456789012345678')).toBe('$123.456789');
  });
});

describe('formatInstant', () => {
  it('renders a UTC instant in a fixed locale', () => {
    expect(formatInstant('2026-12-01T09:00:00.000Z')).toBe('1 Dec 2026, 09:00 UTC');
  });

  it('normalizes offsets to UTC for display', () => {
    expect(formatInstant('2026-12-01T10:00:00+01:00')).toBe('1 Dec 2026, 09:00 UTC');
  });
});

describe('formatUtcMinuteForInput', () => {
  it('produces a datetime-local friendly value from an ISO instant', () => {
    expect(formatUtcMinuteForInput('2026-12-01T09:30:12.345Z')).toBe('2026-12-01T09:30Z');
  });
});
