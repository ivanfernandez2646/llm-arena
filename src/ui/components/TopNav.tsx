import type { Screen } from '../domain/types';
import { classNames } from './classNames';
import { ThemeToggle } from './ThemeToggle';

const NAV_ITEMS: { screen: Screen; href: string; label: string }[] = [
  { screen: 'benchmark', href: '/', label: 'Benchmark' },
  { screen: 'history', href: '/history', label: 'History' },
  { screen: 'analytics', href: '/analytics', label: 'Analytics' },
  { screen: 'admin', href: '/admin', label: 'Admin' },
];

export function TopNav({ activeScreen }: { activeScreen: Screen | null }) {
  return (
    <header className="sticky top-0 z-40 border-b border-line bg-canvas/85 backdrop-blur-md">
      <div className="mx-auto flex max-w-7xl items-center gap-4 px-4 py-3 sm:px-6">
        <a href="/" className="flex shrink-0 items-center gap-2 text-sm font-semibold tracking-tight text-ink">
          <span aria-hidden="true" className="grid size-7 place-items-center rounded-md bg-accent font-mono text-xs text-accent-ink">
            LA
          </span>
          LLM Arena
        </a>
        <nav aria-label="Main navigation" className="flex min-w-0 flex-1 items-center gap-1 overflow-x-auto">
          {NAV_ITEMS.map(item => {
            const isActive = item.screen === activeScreen;
            return (
              <a
                key={item.screen}
                href={item.href}
                aria-current={isActive ? 'page' : undefined}
                className={classNames(
                  'shrink-0 rounded-md px-3 py-1.5 text-sm transition-colors',
                  isActive ? 'bg-raised font-medium text-ink' : 'text-ink-muted hover:text-ink',
                )}
              >
                {item.label}
              </a>
            );
          })}
        </nav>
        <ThemeToggle />
      </div>
    </header>
  );
}
