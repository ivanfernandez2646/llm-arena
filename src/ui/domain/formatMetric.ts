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

/** Formats a canonical decimal cost string without ever routing the value through Number. */
export function formatUsdFromDecimal(value: string | null): string {
  if (value === null) return PENDING_VALUE;
  if (/^0+(\.0*)?$/.test(value)) return '$0';
  const [whole, fraction = ''] = value.split('.');
  const padded = fraction.padEnd(4, '0');
  const leadingZeros = padded.match(/^0*/)?.[0].length ?? 0;
  const precision = whole === '0' && leadingZeros >= 2 ? 6 : 4;
  return `$${whole}.${padded.padEnd(precision, '0').slice(0, precision)}`;
}

export function formatTokensPerSecond(value: number | null): string {
  if (value === null) return PENDING_VALUE;
  return `${value.toFixed(1)} tok/s`;
}

export function formatCount(value: number | null): string {
  if (value === null) return PENDING_VALUE;
  return new Intl.NumberFormat().format(value);
}

export function formatPercent(value: number | null): string {
  if (value === null) return PENDING_VALUE;
  return `${(value * 100).toFixed(1)}%`;
}
