import type { BenchmarkStatus, ErrorCategory, ResultStatus } from '../domain/types';
import type { IconName } from './Icon';

export interface StatusVisual {
  label: string;
  icon: IconName;
  toneClassName: string;
}

export const resultStatusVisuals: Record<ResultStatus, StatusVisual> = {
  queued: { label: 'Queued', icon: 'queued', toneClassName: 'border-queued/40 bg-queued/10 text-queued' },
  running: { label: 'Running', icon: 'spinner', toneClassName: 'border-running/40 bg-running/10 text-running' },
  streaming: { label: 'Streaming', icon: 'radio', toneClassName: 'border-streaming/40 bg-streaming/10 text-streaming' },
  succeeded: { label: 'Succeeded', icon: 'check', toneClassName: 'border-success/40 bg-success/10 text-success' },
  failed: { label: 'Failed', icon: 'x', toneClassName: 'border-danger/40 bg-danger/10 text-danger' },
  timed_out: { label: 'Timed out', icon: 'clock', toneClassName: 'border-warning/40 bg-warning/10 text-warning' },
  interrupted: { label: 'Interrupted', icon: 'alert', toneClassName: 'border-line bg-raised text-ink-muted' },
};

export const benchmarkStatusVisuals: Record<BenchmarkStatus, StatusVisual> = {
  running: { label: 'Running', icon: 'spinner', toneClassName: 'border-running/40 bg-running/10 text-running' },
  succeeded: { label: 'Succeeded', icon: 'check', toneClassName: 'border-success/40 bg-success/10 text-success' },
  partial: { label: 'Partial', icon: 'alert', toneClassName: 'border-warning/40 bg-warning/10 text-warning' },
  failed: { label: 'Failed', icon: 'x', toneClassName: 'border-danger/40 bg-danger/10 text-danger' },
  interrupted: { label: 'Interrupted', icon: 'alert', toneClassName: 'border-line bg-raised text-ink-muted' },
};

export const errorCategoryLabels: Record<ErrorCategory, string> = {
  auth: 'Authentication',
  rate_limit: 'Rate limit',
  timeout: 'Timeout',
  network: 'Network',
  provider: 'Provider',
  interrupted: 'Interrupted',
};
