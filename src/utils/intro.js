export const INTRO_SEEN_KEY = 'knowsphere-intro-seen';

export const INTRO_DURATIONS = Object.freeze({
  first: 5600,
  repeat: 2400,
  reduced: 750,
});

export function prefersReducedMotion() {
  if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') {
    return false;
  }

  return window.matchMedia('(prefers-reduced-motion: reduce)').matches;
}

export function hasSeenIntro() {
  if (typeof window === 'undefined') {
    return false;
  }

  try {
    return window.localStorage.getItem(INTRO_SEEN_KEY) === '1';
  } catch {
    return false;
  }
}

export function markIntroSeen() {
  if (typeof window === 'undefined') {
    return;
  }

  try {
    window.localStorage.setItem(INTRO_SEEN_KEY, '1');
  } catch {
    // Ignore storage errors in restricted browsing contexts.
  }
}

export function getInitialIntroVariant() {
  if (prefersReducedMotion()) {
    return null;
  }

  return hasSeenIntro() ? 'repeat' : 'first';
}

/* Smooth easing helpers (0 -> 1) */
export function clamp01(value) {
  if (value <= 0) return 0;
  if (value >= 1) return 1;
  return value;
}

export function segmentProgress(t, start, end) {
  return clamp01((t - start) / (end - start));
}

export function easeOutCubic(t) {
  const x = clamp01(t);
  return 1 - Math.pow(1 - x, 3);
}

export function easeInOutCubic(t) {
  const x = clamp01(t);
  return x < 0.5 ? 4 * x * x * x : 1 - Math.pow(-2 * x + 2, 3) / 2;
}

export function easeInCubic(t) {
  const x = clamp01(t);
  return x * x * x;
}

export function easeOutQuart(t) {
  const x = clamp01(t);
  return 1 - Math.pow(1 - x, 4);
}
