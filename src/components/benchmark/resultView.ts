const STATUS_LABELS: Record<string, string> = {
  pending: 'Pending',
  running: 'Running',
  streaming: 'Streaming',
  succeeded: 'Succeeded',
  failed: 'Failed',
  timed_out: 'Timed out',
};

const STATUS_SYMBOLS: Record<string, string> = {
  pending: '…',
  running: '⏳',
  streaming: '⏳',
  succeeded: '✓',
  failed: '✗',
  timed_out: '⏱',
};

const TERMINAL_STATUSES = new Set(['succeeded', 'failed', 'timed_out', 'interrupted']);

export function statusLabel(status: string): string {
  return STATUS_LABELS[status] ?? 'Unknown';
}

export function statusSymbol(status: string): string {
  return STATUS_SYMBOLS[status] ?? '·';
}

export function isTerminalStatus(status: string): boolean {
  return TERMINAL_STATUSES.has(status);
}
