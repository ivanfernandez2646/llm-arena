import { describe, expect, it } from 'vitest';
import {
  formatCount,
  formatMilliseconds,
  formatPercent,
  formatTokensPerSecond,
  formatUsd,
  formatUsdFromDecimal,
  PENDING_VALUE,
} from '../../../src/ui/domain/formatMetric';

describe('metric formatting', () => {
  it('renders unknown values as a dash, never as zero', () => {
    expect(formatMilliseconds(null)).toBe(PENDING_VALUE);
    expect(formatUsd(null)).toBe(PENDING_VALUE);
    expect(formatUsdFromDecimal(null)).toBe(PENDING_VALUE);
    expect(formatTokensPerSecond(null)).toBe(PENDING_VALUE);
    expect(formatCount(null)).toBe(PENDING_VALUE);
    expect(formatPercent(null)).toBe(PENDING_VALUE);
    expect(formatMilliseconds(null)).not.toBe('0 ms');
    expect(formatUsd(null)).not.toBe('$0');
  });

  it('keeps genuine zero visibly different from unknown', () => {
    expect(formatMilliseconds(0)).toBe('0 ms');
    expect(formatUsd(0)).toBe('$0');
    expect(formatCount(0)).toBe('0');
    expect(formatPercent(0)).toBe('0.0%');
    expect(formatTokensPerSecond(0)).toBe('0.0 tok/s');
  });

  it('formats known values with their units', () => {
    expect(formatMilliseconds(250)).toBe('250 ms');
    expect(formatMilliseconds(1200)).toBe('1.20 s');
    expect(formatTokensPerSecond(55.5)).toBe('55.5 tok/s');
    expect(formatCount(1234)).toBe('1,234');
    expect(formatPercent(0.5)).toBe('50.0%');
  });

  it('formats small and regular USD amounts with distinct precision', () => {
    expect(formatUsd(0.001)).toBe('$0.001000');
    expect(formatUsd(0.0123)).toBe('$0.0123');
    expect(formatUsd(1.5)).toBe('$1.5000');
  });

  it('formats canonical decimal cost strings without parsing them as numbers', () => {
    expect(formatUsdFromDecimal('0')).toBe('$0');
    expect(formatUsdFromDecimal('0.000')).toBe('$0');
    expect(formatUsdFromDecimal('0.0000795')).toBe('$0.000079');
    expect(formatUsdFromDecimal('0.003')).toBe('$0.003000');
    expect(formatUsdFromDecimal('0.0123')).toBe('$0.0123');
    expect(formatUsdFromDecimal('1.5')).toBe('$1.5000');
    expect(formatUsdFromDecimal('2')).toBe('$2.0000');
  });
});
