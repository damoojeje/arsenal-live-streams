import { useEffect, useState, useCallback } from 'react';

export type Theme = 'light' | 'dark';

/** Read/set the Heritage theme on <html data-theme>, persisted to localStorage. */
export function useTheme(): [Theme, () => void] {
  const [theme, setTheme] = useState<Theme>('light');

  useEffect(() => {
    const cur = (document.documentElement.getAttribute('data-theme') as Theme) || 'light';
    setTheme(cur);
  }, []);

  const toggle = useCallback(() => {
    setTheme((prev) => {
      const next: Theme = prev === 'dark' ? 'light' : 'dark';
      document.documentElement.setAttribute('data-theme', next);
      try { localStorage.setItem('lolli-theme', next); } catch {}
      return next;
    });
  }, []);

  return [theme, toggle];
}
