import { useCallback, useRef } from 'react';
import { prefersReducedMotion } from '../utils/intro.js';

/**
 * Subtle magnetic pointer response for primary hero/studio actions.
 * Disabled automatically on touch devices and prefers-reduced-motion.
 */
export function MagneticLink({ className = '', href, children, onClick }) {
  const ref = useRef(null);

  const handleMove = useCallback((event) => {
    if (event.pointerType === 'touch' || prefersReducedMotion()) return;
    const node = ref.current;
    if (!node) return;
    const rect = node.getBoundingClientRect();
    const dx = (event.clientX - (rect.left + rect.width / 2)) * 0.16;
    const dy = (event.clientY - (rect.top + rect.height / 2)) * 0.22;
    node.style.transform = `translate3d(${dx.toFixed(2)}px, ${dy.toFixed(2)}px, 0)`;
  }, []);

  const handleLeave = useCallback(() => {
    const node = ref.current;
    if (!node) return;
    node.style.transform = 'translate3d(0, 0, 0)';
  }, []);

  return (
    <a
      ref={ref}
      href={href}
      className={`magnetic-action ${className}`}
      onPointerMove={handleMove}
      onPointerLeave={handleLeave}
      onClick={onClick}
    >
      {children}
    </a>
  );
}
