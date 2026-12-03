const MS_PER_DAY = 86_400_000;

/** Formats in UTC so server and client render identical text during hydration. */
export function formatUtcDateTime(iso: string): string {
  return `${iso.slice(0, 16).replace('T', ' ')} UTC`;
}

export function dayOf(iso: string): string {
  return iso.slice(0, 10);
}

export function dayFromNow(daysAgo: number): string {
  return new Date(Date.now() - daysAgo * MS_PER_DAY).toISOString().slice(0, 10);
}

export function todayUtc(): string {
  return new Date().toISOString().slice(0, 10);
}
