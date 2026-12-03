import { useEffect, useState } from 'react';
import { buttonClassName } from './Button';
import { Icon } from './Icon';

const THEME_STORAGE_KEY = 'llm-arena-theme';

export function ThemeToggle() {
  const [isLight, setIsLight] = useState(false);

  useEffect(() => {
    setIsLight(!document.documentElement.classList.contains('dark'));
  }, []);

  function toggleTheme() {
    const nextIsLight = !isLight;
    setIsLight(nextIsLight);
    document.documentElement.classList.toggle('dark', !nextIsLight);
    try {
      localStorage.setItem(THEME_STORAGE_KEY, nextIsLight ? 'light' : 'dark');
    } catch {
      // Storage can be unavailable (private mode); the theme still applies for this page view.
    }
  }

  return (
    <button
      type="button"
      onClick={toggleTheme}
      aria-label={isLight ? 'Switch to dark theme' : 'Switch to light theme'}
      className={buttonClassName('ghost', 'sm')}
    >
      <Icon name={isLight ? 'moon' : 'sun'} className="size-3.5" />
      <span className="hidden sm:inline">{isLight ? 'Dark' : 'Light'}</span>
    </button>
  );
}
