import { useEffect } from 'react';

/**
 * Subtle pointer spotlight variables for the auth/workspace shell.
 * Decorative only; disabled for reduced motion and coarse pointers.
 */
export function useTilt() {
  useEffect(() => {
    if (typeof window === 'undefined') return undefined;
    const reduced = window.matchMedia('(prefers-reduced-motion: reduce)');
    const fine = window.matchMedia('(pointer: fine)');
    if (reduced.matches || !fine.matches) return undefined;
    const root = document.documentElement;
    let raf = 0;
    function onMove(event) {
      if (raf) return;
      raf = requestAnimationFrame(() => {
        raf = 0;
        root.style.setProperty('--mx', `${(event.clientX / window.innerWidth) * 100}%`);
        root.style.setProperty('--my', `${(event.clientY / window.innerHeight) * 100}%`);
      });
    }
    window.addEventListener('pointermove', onMove, { passive: true });
    return () => {
      window.removeEventListener('pointermove', onMove);
      if (raf) cancelAnimationFrame(raf);
    };
  }, []);
}
