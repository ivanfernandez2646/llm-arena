import { describe, expect, it } from 'vitest';
import { isTerminalStatus, statusLabel, statusSymbol } from '../../../src/components/benchmark/resultView';

describe('statusLabel', () => {
  it('maps every result status to a human label', () => {
    expect(statusLabel('pending')).toBe('Pending');
    expect(statusLabel('running')).toBe('Running');
    expect(statusLabel('streaming')).toBe('Streaming');
    expect(statusLabel('succeeded')).toBe('Succeeded');
    expect(statusLabel('failed')).toBe('Failed');
    expect(statusLabel('timed_out')).toBe('Timed out');
    expect(statusLabel('interrupted')).toBe('Unknown');
  });
});

describe('statusSymbol', () => {
  it('pairs every status with non-color-only iconography', () => {
    for (const status of ['pending', 'running', 'streaming', 'succeeded', 'failed', 'timed_out']) {
      expect(statusSymbol(status).length).toBeGreaterThan(0);
      expect(statusSymbol(status)).not.toBe('');
    }
  });

  it('marks success and failure with different symbols', () => {
    expect(statusSymbol('succeeded')).not.toBe(statusSymbol('failed'));
    expect(statusSymbol('succeeded')).not.toBe(statusSymbol('timed_out'));
  });
});

describe('isTerminalStatus', () => {
  it('classifies terminal and non-terminal states', () => {
    for (const terminal of ['succeeded', 'failed', 'timed_out', 'interrupted']) {
      expect(isTerminalStatus(terminal)).toBe(true);
    }
    for (const nonTerminal of ['pending', 'running', 'streaming']) {
      expect(isTerminalStatus(nonTerminal)).toBe(false);
    }
  });
});
