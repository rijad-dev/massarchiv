// Smooth Scrolling (Lenis) und alles, was am Scroll hängt: Header ein- und
// ausblenden, Fortschrittslinie, leichte Neigung der Bilder. Werte gehen als
// CSS-Variablen an das Dokument und als kleiner Store an React, damit nicht
// die ganze App bei jedem Frame neu rendert.

import { useEffect, useSyncExternalStore } from 'react';
import Lenis from 'lenis';

let lenis = null;
let state = { hidden: false, top: true };
const listeners = new Set();

function setState(next) {
  if (next.hidden === state.hidden && next.top === state.top) return;
  state = next;
  listeners.forEach((fn) => fn());
}

export function useScrollState() {
  return useSyncExternalStore(
    (fn) => { listeners.add(fn); return () => listeners.delete(fn); },
    () => state,
  );
}

export function scrollToTop() {
  if (lenis) lenis.scrollTo(0);
  else window.scrollTo({ top: 0, behavior: 'smooth' });
}

const reducedMotion = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches;

export function useSmoothScroll() {
  useEffect(() => {
    const root = document.documentElement;
    let lastY = window.scrollY;
    let raf = 0;

    const onScroll = (y, velocity = 0) => {
      const max = Math.max(1, root.scrollHeight - window.innerHeight);
      root.style.setProperty('--progress', String(Math.min(1, Math.max(0, y / max))));
      if (!reducedMotion()) {
        const skew = Math.max(-2.2, Math.min(2.2, velocity * 0.12));
        root.style.setProperty('--skew', `${skew.toFixed(2)}deg`);
      }
      const delta = y - lastY;
      if (Math.abs(delta) > 6) {
        setState({ hidden: delta > 0 && y > 140, top: y < 24 });
        lastY = y;
      } else if (y < 24) {
        setState({ hidden: false, top: true });
      }
    };

    if (reducedMotion()) {
      const handler = () => onScroll(window.scrollY);
      window.addEventListener('scroll', handler, { passive: true });
      return () => window.removeEventListener('scroll', handler);
    }

    lenis = new Lenis({ lerp: 0.1, wheelMultiplier: 1, smoothWheel: true });
    lenis.on('scroll', (e) => onScroll(e.scroll, e.velocity));
    const loop = (time) => {
      lenis.raf(time);
      raf = requestAnimationFrame(loop);
    };
    raf = requestAnimationFrame(loop);
    // Bei Stillstand die Neigung zurücksetzen.
    const settle = setInterval(() => {
      if (lenis && Math.abs(lenis.velocity) < 0.05) root.style.setProperty('--skew', '0deg');
    }, 200);
    return () => {
      cancelAnimationFrame(raf);
      clearInterval(settle);
      lenis.destroy();
      lenis = null;
    };
  }, []);
}

// Bei offenen Overlays (Modal, Menü) den Seiten-Scroll anhalten.
export function useScrollLock(active) {
  useEffect(() => {
    if (!active) return undefined;
    lenis?.stop();
    const prev = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      lenis?.start();
      document.body.style.overflow = prev;
    };
  }, [active]);
}
