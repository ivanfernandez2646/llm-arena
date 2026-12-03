import Decimal from 'decimal.js-light';

const DISPLAY_DECIMALS = 6;
const SMALLEST_DISPLAYED_UNIT = new Decimal('0.000001');

export function formatUsdRate(value: string): string {
  const amount = new Decimal(value);
  if (amount.isZero()) {
    return '$0';
  }
  if (amount.lessThan(SMALLEST_DISPLAYED_UNIT)) {
    return '<$0.000001';
  }
  return `$${amount.toFixed(DISPLAY_DECIMALS).replace(/0+$/, '').replace(/\.$/, '')}`;
}

const instantFormatter = new Intl.DateTimeFormat('en-GB', {
  dateStyle: 'medium',
  timeStyle: 'short',
  timeZone: 'UTC',
});

export function formatInstant(value: string): string {
  return `${instantFormatter.format(new Date(value))} UTC`;
}

export function formatUtcMinuteForInput(value: string): string {
  return `${value.slice(0, 16)}Z`;
}
