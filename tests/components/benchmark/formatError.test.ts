import { describe, expect, it } from 'vitest';
import { formatErrorCategory, formatErrorMessage } from '../../../src/components/benchmark/formatError';

describe('formatErrorCategory', () => {
  it('maps every stable category to a human label', () => {
    expect(formatErrorCategory('configuration')).toBe('Configuration');
    expect(formatErrorCategory('authentication')).toBe('Authentication');
    expect(formatErrorCategory('rate_limit')).toBe('Rate limit');
    expect(formatErrorCategory('timeout')).toBe('Timed out');
    expect(formatErrorCategory('network')).toBe('Network');
    expect(formatErrorCategory('provider')).toBe('Provider');
    expect(formatErrorCategory('invalid_response')).toBe('Invalid response');
    expect(formatErrorCategory('interrupted')).toBe('Interrupted');
    expect(formatErrorCategory('unknown')).toBe('Unknown');
  });

  it('falls back to Unknown for null or unrecognized categories', () => {
    expect(formatErrorCategory(null)).toBe('Unknown');
    expect(formatErrorCategory('mystery')).toBe('Unknown');
  });
});

describe('formatErrorMessage', () => {
  it('shows the sanitized provider message when present', () => {
    expect(formatErrorMessage('authentication', 'The provider rejected the credential (HTTP 401)')).toBe(
      'The provider rejected the credential (HTTP 401)',
    );
  });

  it('builds a safe fallback message from the category', () => {
    expect(formatErrorMessage('network', null)).toBe('The attempt failed with a network error');
    expect(formatErrorMessage(null, '')).toBe('The attempt failed with a unknown error');
  });
});
