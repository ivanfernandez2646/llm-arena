import Decimal from 'decimal.js-light';
import { formatUsdRate } from '../admin/formatPrice';

export const UNKNOWN_VALUE = '—';

const numberFormatter = new Intl.NumberFormat('en-US');

function formatDecimalAmount(value: string): string {
  let display = new Decimal(value).toFixed(6);
  if (display.includes('.')) {
    display = display.replace(/0+$/, '').replace(/\.$/, '');
  }
  return numberFormatter.format(Number(display));
}

export function formatTtft(ms: number | null): string {
  return ms === null ? UNKNOWN_VALUE : `${numberFormatter.format(ms)} ms`;
}

export function formatTotalTime(ms: number | null, succeeded: boolean): string {
  return ms === null ? UNKNOWN_VALUE : `${numberFormatter.format(ms)} ms`;
}

export function totalTimeLabel(succeeded: boolean): 'Response time' | 'Elapsed time' {
  return succeeded ? 'Response time' : 'Elapsed time';
}

export function formatThroughput(tokensPerSecond: string | null): string {
  if (tokensPerSecond === null) {
    return UNKNOWN_VALUE;
  }
  return `${formatDecimalAmount(tokensPerSecond)} tokens/s`;
}

export function formatTokens(count: number | null): string {
  return count === null ? UNKNOWN_VALUE : numberFormatter.format(count);
}

export function formatCost(
  amount: string | null,
  state: 'calculated' | 'unavailable',
  reason?: string | null,
): string {
  if (state === 'calculated') {
    return amount === null ? UNKNOWN_VALUE : formatUsdRate(amount);
  }
  return reason ? `Unavailable (${reason})` : 'Unavailable';
}

export function formatProviderCost(amount: string | null, unit: 'usd' | 'credits' | null): string {
  if (amount === null || unit === null) {
    return UNKNOWN_VALUE;
  }
  return unit === 'usd' ? formatUsdRate(amount) : `${formatDecimalAmount(amount)} credits`;
}
