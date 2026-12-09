/** Formats in UTC so server and client render identical text during hydration. */
export function formatUtcDateTime(iso: string): string {
  return `${iso.slice(0, 16).replace('T', ' ')} UTC`;
}
