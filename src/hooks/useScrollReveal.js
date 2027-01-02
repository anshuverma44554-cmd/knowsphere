import { useEffect } from 'react';
import { prefersReducedMotion } from '../utils/intro.js';

/**
 * Lightweight IntersectionObserver scroll choreography.
 * Adds `.is-visible` once elements enter the viewport; respects reduced motion.
 */
export function useScrollReveal() {
  useEffect(() => {
    const targets = document.querySelectorAll('[data-reveal]');
    if (targets.length === 0) return undefined;

    if (prefersReducedMotion() || typeof IntersectionObserver !== 'function') {
      targets.forEach((el) => el.classList.add('is-visible'));
      return undefined;
    }

    const observer = new IntersectionObserver(
      (entries) => {
        entries.forEach((entry) => {
          if (entry.isIntersecting) {
            entry.target.classList.add('is-visible');
            observer.unobserve(entry.target);
          }
        });
      },
      { threshold: 0.12, rootMargin: '0px 0px -48px 0px' }
    );

    targets.forEach((el) => observer.observe(el));
    return () => observer.disconnect();
  }, []);
}
