import { createContext, useCallback, useEffect, useMemo, useState } from 'react';
import {
  applyThemeToDocument,
  getStoredThemeMode,
  isValidThemeMode,
  persistThemeMode,
  resolveTheme,
} from '../utils/theme.js';

export const ThemeContext = createContext(null);

export function ThemeProvider({ children }) {
  const [mode, setModeState] = useState(() => getStoredThemeMode());
  const [resolvedTheme, setResolvedTheme] = useState(() => resolveTheme(getStoredThemeMode()));

  // Apply theme attributes and keep document in sync whenever mode or system theme changes.
  useEffect(() => {
    const nextResolved = resolveTheme(mode);
    setResolvedTheme(nextResolved);
    applyThemeToDocument(mode, nextResolved);
    persistThemeMode(mode);
  }, [mode]);

  // Listen to OS color-scheme changes while in Auto mode.
  useEffect(() => {
    if (mode !== 'auto' || typeof window === 'undefined' || !window.matchMedia) {
      return undefined;
    }

    const mediaQuery = window.matchMedia('(prefers-color-scheme: dark)');

    const handleChange = (event) => {
      const nextResolved = event.matches ? 'dark' : 'light';
      setResolvedTheme(nextResolved);
      applyThemeToDocument('auto', nextResolved);
    };

    mediaQuery.addEventListener('change', handleChange);
    return () => mediaQuery.removeEventListener('change', handleChange);
  }, [mode]);

  const setMode = useCallback((nextMode) => {
    if (isValidThemeMode(nextMode)) {
      setModeState(nextMode);
    }
  }, []);

  const value = useMemo(
    () => ({
      mode,
      resolvedTheme,
      setMode,
    }),
    [mode, resolvedTheme, setMode]
  );

  return <ThemeContext.Provider value={value}>{children}</ThemeContext.Provider>;
}
