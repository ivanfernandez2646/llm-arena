const CATEGORY_LABELS: Record<string, string> = {
  configuration: 'Configuration',
  authentication: 'Authentication',
  rate_limit: 'Rate limit',
  timeout: 'Timed out',
  network: 'Network',
  provider: 'Provider',
  invalid_response: 'Invalid response',
  interrupted: 'Interrupted',
  unknown: 'Unknown',
};

export function formatErrorCategory(category: string | null): string {
  if (category === null) {
    return CATEGORY_LABELS['unknown'] as string;
  }
  return CATEGORY_LABELS[category] ?? (CATEGORY_LABELS['unknown'] as string);
}

export function formatErrorMessage(category: string | null, message: string | null): string {
  if (message !== null && message.trim().length > 0) {
    return message;
  }
  return `The attempt failed with a ${formatErrorCategory(category).toLowerCase()} error`;
}
