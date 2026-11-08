import { createContext, useContext, useEffect, useState } from 'react';

// Light/dark theme, toggled by the user and remembered across visits.
// The actual colours live in styles.css: the dark palette applies whenever
// <html data-theme="dark"> is set, which is all this provider does.
//
// index.html sets data-theme before React mounts (see the inline script there)
// so there is no flash of the wrong theme on load.

const ThemeContext = createContext(null);
const STORAGE_KEY = 'classpulse-theme';

function initialTheme() {
  // Prefer whatever the inline script already resolved onto <html>.
  const attr = document.documentElement.getAttribute('data-theme');
  if (attr === 'light' || attr === 'dark') return attr;
  try {
    const stored = localStorage.getItem(STORAGE_KEY);
    if (stored === 'light' || stored === 'dark') return stored;
  } catch { /* localStorage may be unavailable */ }
  return window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light';
}

export function ThemeProvider({ children }) {
  const [theme, setThemeState] = useState(initialTheme);

  // Keep the <html> attribute in sync with the current theme.
  useEffect(() => {
    document.documentElement.setAttribute('data-theme', theme);
  }, [theme]);

  // Only an explicit choice is persisted, so the system preference is honoured
  // until the user actually flips the switch.
  const setTheme = (next) => {
    setThemeState(next);
    try { localStorage.setItem(STORAGE_KEY, next); } catch { /* ignore */ }
  };

  const value = {
    theme,
    isDark: theme === 'dark',
    setTheme,
    toggle: () => setTheme(theme === 'dark' ? 'light' : 'dark'),
  };

  return <ThemeContext.Provider value={value}>{children}</ThemeContext.Provider>;
}

export const useTheme = () => useContext(ThemeContext);
