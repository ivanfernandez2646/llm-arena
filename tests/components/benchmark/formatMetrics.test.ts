import { describe, expect, it } from 'vitest';
import {
  formatCost,
  formatProviderCost,
  formatThroughput,
  formatTokens,
  formatTotalTime,
  formatTtft,
  totalTimeLabel,
  UNKNOWN_VALUE,
} from '../../../src/components/benchmark/formatMetrics';

describe('formatTtft', () => {
  it('renders unknown values as a dash, never as 0', () => {
    expect(formatTtft(null)).toBe(UNKNOWN_VALUE);
    expect(formatTtft(null)).not.toBe('0 ms');
  });

  it('formats genuine zero distinctly from unknown', () => {
    expect(formatTtft(0)).toBe('0 ms');
    expect(formatTtft(250)).toBe('250 ms');
  });
});

describe('formatTotalTime', () => {
  it('renders unknown values as a dash and keeps zero visible', () => {
    expect(formatTotalTime(null, true)).toBe(UNKNOWN_VALUE);
    expect(formatTotalTime(0, true)).toBe('0 ms');
    expect(formatTotalTime(1200, true)).toBe('1,200 ms');
  });

  it('labels the elapsed time of unsuccessful attempts distinctly', () => {
    expect(totalTimeLabel(true)).toBe('Response time');
    expect(totalTimeLabel(false)).toBe('Elapsed time');
  });
});

describe('formatThroughput', () => {
  it('renders unknown throughput as a dash, never as 0 tokens/s', () => {
    expect(formatThroughput(null)).toBe(UNKNOWN_VALUE);
  });

  it('formats known throughput with its unit, trimming display zeros', () => {
    expect(formatThroughput('55.5')).toBe('55.5 tokens/s');
    expect(formatThroughput('50')).toBe('50 tokens/s');
    expect(formatThroughput('0')).toBe('0 tokens/s');
  });
});

describe('formatTokens', () => {
  it('renders unknown usage as a dash and keeps genuine zero visible', () => {
    expect(formatTokens(null)).toBe(UNKNOWN_VALUE);
    expect(formatTokens(0)).toBe('0');
    expect(formatTokens(1234)).toBe('1,234');
  });
});

describe('formatCost', () => {
  it('renders calculated costs as USD, including genuine zero', () => {
    expect(formatCost('0.0123', 'calculated')).toBe('$0.0123');
    expect(formatCost('0', 'calculated')).toBe('$0');
  });

  it('renders unavailable costs with their reason, visibly different from zero', () => {
    expect(formatCost(null, 'unavailable', 'missing_price')).toBe('Unavailable (missing_price)');
    expect(formatCost(null, 'unavailable', 'no_usage')).toBe('Unavailable (no_usage)');
    expect(formatCost(null, 'unavailable', null)).toBe('Unavailable');
    expect(formatCost(null, 'unavailable', 'missing_price')).not.toBe('$0');
  });

  it('never invents an amount for a malformed calculated state', () => {
    expect(formatCost(null, 'calculated')).toBe(UNKNOWN_VALUE);
  });
});

describe('formatProviderCost', () => {
  it('keeps the unit label visible on every known provider cost', () => {
    expect(formatProviderCost('0.25', 'credits')).toBe('0.25 credits');
    expect(formatProviderCost('0.5', 'usd')).toBe('$0.5');
  });

  it('renders missing provider cost as a dash, never as zero', () => {
    expect(formatProviderCost(null, null)).toBe(UNKNOWN_VALUE);
    expect(formatProviderCost('0.25', null)).toBe(UNKNOWN_VALUE);
  });
});
