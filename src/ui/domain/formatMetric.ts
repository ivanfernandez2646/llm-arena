/** Shown for pending or unavailable measurements. Zero is always formatted as a real value. */
export const PENDING_VALUE = '—';

export function formatMilliseconds(value: number | null): string {
  if (value === null) return PENDING_VALUE;
  if (value < 1000) return `${Math.round(value)} ms`;
  return `${(value / 1000).toFixed(2)} s`;
}

export function formatUsd(value: number | null): string {
  if (value === null) return PENDING_VALUE;
  if (value === 0) return '$0';
  return `$${value < 0.01 ? value.toFixed(6) : value.toFixed(4)}`;
}

export function formatTokensPerSecond(value: number | null): string {
  if (value === null) return PENDING_VALUE;
  return `${value.toFixed(1)} tok/s`;
}

export function formatCount(value: number | null): string {
  if (value === null) return PENDING_VALUE;
  return String(value).replace(/\B(?=(\d{3})+(?!\d))/g, ',');
}

export function formatPercent(value: number | null): string {
  if (value === null) return PENDING_VALUE;
  return `${(value * 100).toFixed(1)}%`;
}
