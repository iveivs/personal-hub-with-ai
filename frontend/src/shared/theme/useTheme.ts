import { useEffect, useState } from 'react';
import { parseTheme, THEME_KEY, type ThemePreference } from './theme';

function loadTheme(): ThemePreference {
  try { return parseTheme(localStorage.getItem(THEME_KEY)); }
  catch { return 'system'; }
}

export function useTheme() {
  const [theme, setTheme] = useState<ThemePreference>(loadTheme);
  useEffect(() => {
    if (theme === 'system') delete document.documentElement.dataset.theme;
    else document.documentElement.dataset.theme = theme;
    try {
      if (theme === 'system') localStorage.removeItem(THEME_KEY);
      else localStorage.setItem(THEME_KEY, theme);
    } catch { /* Theme still applies when storage is unavailable. */ }
  }, [theme]);
  return { theme, setTheme };
}
