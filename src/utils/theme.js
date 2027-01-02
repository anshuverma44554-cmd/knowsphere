export const THEME_STORAGE_KEY = 'knowsphere-theme-mode';

export const THEME_MODES = Object.freeze(['light', 'dark', 'auto']);

export const DEFAULT_THEME_MODE = 'auto';

export function isValidThemeMode(value) {
  return THEME_MODES.includes(value);
}

export function getStoredThemeMode() {
  if (typeof window === 'undefined') {
    return DEFAULT_THEME_MODE;
  }

  try {
    const stored = window.localStorage.getItem(THEME_STORAGE_KEY);
    return isValidThemeMode(stored) ? stored : DEFAULT_THEME_MODE;
  } catch {
    return DEFAULT_THEME_MODE;
  }
}

export function persistThemeMode(mode) {
  if (typeof window === 'undefined' || !isValidThemeMode(mode)) {
    return;
  }

  try {
    window.localStorage.setItem(THEME_STORAGE_KEY, mode);
  } catch {
    // Ignore storage quota or privacy-mode errors.
  }
}

export function getSystemTheme() {
  if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') {
    return 'light';
  }

  return window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light';
}

export function resolveTheme(mode) {
  if (mode === 'auto') {
    return getSystemTheme();
  }

  return mode === 'dark' ? 'dark' : 'light';
}

export function applyThemeToDocument(mode, resolvedTheme) {
  if (typeof document === 'undefined') {
    return;
  }

  const root = document.documentElement;
  root.dataset.themeMode = mode;
  root.dataset.theme = resolvedTheme;
  root.style.colorScheme = resolvedTheme;
}
