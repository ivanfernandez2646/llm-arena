import type { Screen } from './types';

export interface Route {
  screen: Screen | 'notFound';
  benchmarkId: string | null;
}

export const DEFAULT_ROUTE: Route = { screen: 'benchmark', benchmarkId: null };

export function parseRoute(hash: string): Route {
  const [first = '', second = ''] = hash.replace(/^#\/?/, '').split('/').filter(Boolean);

  if (first === '' || first === 'benchmark') return DEFAULT_ROUTE;
  if (first === 'history') return { screen: 'history', benchmarkId: second || null };
  if (first === 'analytics') return { screen: 'analytics', benchmarkId: null };
  if (first === 'admin') return { screen: 'admin', benchmarkId: null };
  return { screen: 'notFound', benchmarkId: null };
}

export function screenHref(screen: Screen): string {
  return screen === 'benchmark' ? '#/' : `#/${screen}`;
}
