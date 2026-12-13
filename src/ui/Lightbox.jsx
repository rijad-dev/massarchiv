// Bildansicht: Das angeklickte Bild fliegt heraus und biegt sich dabei
// („Bending Images“), blättern mit Pfeilen, Tasten und Wischen; Esc oder X
// schließt zurück ins Bild. In Ruhe zeigt ein normales <img> (scharf,
// zugänglich); bewegt wird über WebGL, ohne WebGL per CSS.
//
// images: [{ src, alt?, cors?, preview? }]. preview ist eine schnell
// verfügbare kleinere Fassung, mit der die Bewegung startet, falls das große
// Bild noch lädt. origin: { el } (Vorschaubild im DOM) oder { rect }.

import React, { useCallback, useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { motion, useReducedMotion } from 'motion/react';
import { X, ChevronLeft, ChevronRight } from 'lucide-react';
import { useScrollLock } from '../app/scroll.js';
import { createStage, CLOSE_SPRING } from './bend/stage.js';
import { containRect, coverCrop, fitInViewport } from './bend/geometry.js';

const MARGINS = { top: 72, right: 88, bottom: 48, left: 88 };
const MARGINS_SMALL = { top: 64, right: 12, bottom: 64, left: 12 };
const EASE = [0.16, 1, 0.3, 1];

const viewport = () => ({ w: window.innerWidth, h: window.innerHeight });
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const within = (p, ms) => Promise.race([p, wait(ms).then(() => null)]).catch(() => null);

function loadImage(src, cors) {
  return new Promise((resolve, reject) => {
    const img = new Image();
    if (cors) img.crossOrigin = 'anonymous';
    img.decoding = 'async';
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error('Bild lädt nicht'));
    img.src = src;
  });
}

// Wo das Bild in Ruhe steht: so groß wie möglich, nie größer als das Original.
function restRect(img) {
  const vp = viewport();
  return fitInViewport({ w: img.naturalWidth, h: img.naturalHeight }, vp, vp.w < 768 ? MARGINS_SMALL : MARGINS);
}

// Sichtbares Bild des Ursprungs auf dem Bildschirm (object-fit beachtet).
function originOf(origin) {
  const el = origin?.el;
  if (el?.isConnected) {
    const r = el.getBoundingClientRect();
    if (r.width < 2 || r.height < 2) return null;
    const cs = getComputedStyle(el);
    const pad = (k) => parseFloat(cs[k]) || 0;
    const box = { x: r.left + pad('paddingLeft'), y: r.top + pad('paddingTop'), w: r.width - pad('paddingLeft') - pad('paddingRight'), h: r.height - pad('paddingTop') - pad('paddingBottom') };
    const natural = { w: el.naturalWidth || box.w, h: el.naturalHeight || box.h };
    if (cs.objectFit === 'cover') return coverCrop(box, natural);
    if (cs.objectFit === 'contain' || cs.objectFit === 'scale-down') return { rect: containRect(box, natural), crop: undefined };
    return { rect: box, crop: undefined };
  }
  return origin?.rect ? { rect: origin.rect, crop: undefined } : null;
}

const visible = (rect) => {
  const vp = viewport();
  return rect.x + rect.w > 0 && rect.y + rect.h > 0 && rect.x < vp.w && rect.y < vp.h;
};

export default function Lightbox({ images, startIndex = 0, origin = null, onClose, renderActions }) {
  const reduce = useReducedMotion();
  const count = images.length;
  const [index, setIndex] = useState(() => Math.min(Math.max(startIndex, 0), Math.max(count - 1, 0)));
  const [phase, setPhase] = useState('opening');
  const [rest, setRest] = useState({});
  const [ready, setReady] = useState({});
  const rootRef = useRef(null);
  const canvasRef = useRef(null);
  const ghostRef = useRef(null);
  const stageRef = useRef(null);
  const cache = useRef(new Map());
  const start = useRef({ index, origin, focus: null });
  const busy = useRef(true);
  const swipe = useRef(null);
  // Die Liste über eine Ref lesen: Eine neue Liste vom Elternteil (gleicher
  // Inhalt, neues Array) darf das Öffnen nicht noch einmal starten.
  const list = useRef(images);
  useEffect(() => { list.current = images; }, [images]);
  useScrollLock(true);

  const load = useCallback((i) => {
    const it = list.current[i];
    if (!it) return Promise.reject(new Error('Kein Bild'));
    if (!cache.current.has(it.src)) cache.current.set(it.src, loadImage(it.src, it.cors));
    return cache.current.get(it.src);
  }, []);

  // Bühne aufbauen, Ursprung ausblenden (es fliegt ja heraus), Fokus merken.
  useEffect(() => {
    const s = start.current;
    s.focus = document.activeElement;
    const stage = createStage({ canvas: canvasRef.current, ghost: ghostRef.current });
    stageRef.current = stage;
    const el = s.origin?.el;
    const before = el?.style.visibility ?? '';
    if (el) el.style.visibility = 'hidden';
    const onResize = () => {
      stage.resize();
      for (const [i, p] of cache.current) p.then((img) => setRest((r) => ({ ...r, [i]: restRect(img) }))).catch(() => {});
    };
    window.addEventListener('resize', onResize);
    rootRef.current?.querySelector('[data-close]')?.focus();
    return () => {
      window.removeEventListener('resize', onResize);
      stage.dispose();
      if (el) el.style.visibility = before;
      if (s.focus?.isConnected) s.focus.focus?.();
    };
  }, []);

  // Öffnen: großes Bild kurz abwarten, sonst mit der Vorschau losfliegen.
  useEffect(() => {
    let alive = true;
    const i0 = start.current.index;
    const it = list.current[i0];
    (async () => {
      const from = originOf(start.current.origin);
      const full = load(i0);
      let img = await within(full, 150);
      if (!img && it?.preview) img = await within(loadImage(it.preview, it.cors), 1200);
      if (!img) img = await within(full, from ? 1600 : 8000);
      if (!alive) return;
      const to = img ? restRect(img) : null;
      if (to) setRest((r) => ({ ...r, [it.src]: to }));
      if (!reduce && from && img && to) await stageRef.current.fly({ img, from: from.rect, fromCrop: from.crop, to, radius: [8, 14] });
      if (!alive) return;
      busy.current = false;
      setPhase('open');
    })();
    return () => { alive = false; };
  }, [load, reduce]);

  // Ist das große Bild im DOM fertig, verschwindet die Bewegungsfläche.
  const onShown = (src) => {
    setReady((r) => ({ ...r, [src]: true }));
    if (!busy.current) stageRef.current?.clear();
  };
  useEffect(() => {
    if (phase === 'open' && ready[images[index]?.src]) stageRef.current?.clear();
  }, [phase, ready, images, index]);

  const close = useCallback(async () => {
    if (busy.current && phase !== 'open') {
      onClose();
      return;
    }
    busy.current = true;
    setPhase('closing');
    const stage = stageRef.current;
    const it = images[index];
    const img = await within(load(index), 300);
    const from = rest[it.src] ?? (img ? restRect(img) : null);
    const back = index === start.current.index ? originOf(start.current.origin) : null;
    if (!reduce && img && from) {
      if (back && visible(back.rect)) await stage.fly({ img, from, to: back.rect, toCrop: back.crop, radius: [14, 8], spring: CLOSE_SPRING });
      else {
        const to = { x: from.x + from.w * 0.08, y: from.y + from.h * 0.14, w: from.w * 0.84, h: from.h * 0.84 };
        await stage.fly({ img, from, to, alpha: [1, 0], radius: [14, 14], spring: CLOSE_SPRING });
      }
    }
    onClose();
  }, [images, index, load, onClose, phase, reduce, rest]);

  const go = useCallback(async (dir, velocity = 0) => {
    const next = index + dir;
    if (busy.current || next < 0 || next >= count) return;
    busy.current = true;
    setPhase('moving');
    const [a, b] = await Promise.all([within(load(index), 300), within(load(next), 900)]);
    const vp = viewport();
    if (!reduce && a && b) {
      const ra = rest[images[index].src] ?? restRect(a);
      const rb = restRect(b);
      setRest((r) => ({ ...r, [images[next].src]: rb }));
      await stageRef.current.slide({
        planes: [{ img: a, rect: ra }, { img: b, rect: { ...rb, x: rb.x + dir * vp.w } }],
        distance: -dir * vp.w,
        velocity,
      });
    } else if (b) {
      setRest((r) => ({ ...r, [images[next].src]: restRect(b) }));
    }
    setIndex(next);
    busy.current = false;
    setPhase('open');
  }, [count, images, index, load, reduce, rest]);

  // Tastatur: vor allen anderen Esc-Handlern (z. B. der Leinwand darunter).
  useEffect(() => {
    const onKey = (e) => {
      if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); close(); }
      else if (e.key === 'ArrowRight') { e.preventDefault(); e.stopPropagation(); go(1); }
      else if (e.key === 'ArrowLeft') { e.preventDefault(); e.stopPropagation(); go(-1); }
      else if (e.key === 'Tab') {
        const f = [...(rootRef.current?.querySelectorAll('button:not([disabled]), a[href]') ?? [])];
        if (!f.length) return;
        const at = f.indexOf(document.activeElement);
        e.preventDefault();
        f[(at + (e.shiftKey ? -1 : 1) + f.length) % f.length].focus();
      }
    };
    window.addEventListener('keydown', onKey, true);
    return () => window.removeEventListener('keydown', onKey, true);
  }, [close, go]);

  const onPointerDown = (e) => { swipe.current = { x: e.clientX, y: e.clientY, t: performance.now() }; };
  const onPointerUp = (e) => {
    const s = swipe.current;
    swipe.current = null;
    if (!s) return;
    const dx = e.clientX - s.x;
    const dy = e.clientY - s.y;
    const dt = Math.max(performance.now() - s.t, 16);
    if (Math.abs(dx) > 48 && Math.abs(dx) > Math.abs(dy) * 1.4) go(dx < 0 ? 1 : -1, (dx / dt) * 1000);
    else if (Math.abs(dx) < 6 && Math.abs(dy) < 6 && e.target === e.currentTarget) close();
  };

  const current = images[index];
  const rect = current ? rest[current.src] : null;
  const showDom = phase === 'open' && rect;
  const chrome = phase === 'open' || phase === 'moving';

  return createPortal(
    <div ref={rootRef} className="fixed inset-0 z-[80]" role="dialog" aria-modal="true" aria-label="Bildansicht">
      <motion.div
        aria-hidden
        className="absolute inset-0 bg-canvas"
        initial={{ opacity: 0 }}
        animate={{ opacity: phase === 'closing' ? 0 : 1 }}
        transition={{ duration: phase === 'closing' ? 0.35 : 0.45, ease: EASE }}
      />
      <div className="absolute inset-0 touch-pan-y" onPointerDown={onPointerDown} onPointerUp={onPointerUp}>
        {/* Einblenden weich, Ausblenden sofort: Sonst steht beim Blättern und
            Schließen ein Geist des Bildes neben der bewegten Fläche. */}
        {current && rect && (
          <img
            key={current.src}
            src={current.src}
            alt={current.alt ?? `Bild ${index + 1} von ${count}`}
            crossOrigin={current.cors ? 'anonymous' : undefined}
            draggable={false}
            onLoad={() => onShown(current.src)}
            className="pointer-events-none absolute select-none rounded-[14px] bg-surface object-contain"
            style={{ left: rect.x, top: rect.y, width: rect.w, height: rect.h, opacity: showDom && ready[current.src] ? 1 : 0, transition: showDom ? 'opacity 150ms' : 'none' }}
          />
        )}
      </div>
      <canvas ref={canvasRef} aria-hidden className="pointer-events-none absolute inset-0 h-full w-full" />
      <img ref={ghostRef} alt="" aria-hidden className="pointer-events-none fixed left-0 top-0 hidden origin-center object-contain" />

      <motion.div
        className="pointer-events-none absolute inset-x-0 top-0 flex h-16 items-center justify-between gap-3 px-3 md:px-5"
        initial={{ opacity: 0, y: -8 }}
        animate={{ opacity: chrome ? 1 : 0, y: chrome ? 0 : -8 }}
        transition={{ duration: 0.3, ease: EASE }}
      >
        <button type="button" data-close className="btn pointer-events-auto" onClick={close}>
          <X size={16} strokeWidth={1.5} aria-hidden /> Schließen
        </button>
        <span className="t-mono text-[13px] text-ink-2" aria-live="polite">{index + 1} / {count}</span>
        <span className="pointer-events-auto flex min-w-[6.5rem] justify-end gap-2">{renderActions?.(index)}</span>
      </motion.div>

      {count > 1 && (
        <>
          <button type="button" className="btn btn-icon absolute left-4 top-1/2 hidden -translate-y-1/2 transition-opacity duration-300 md:inline-flex" style={{ opacity: chrome ? 1 : 0 }} onClick={() => go(-1)} disabled={index === 0 || !chrome} aria-label="Vorheriges Bild">
            <ChevronLeft size={18} strokeWidth={1.5} />
          </button>
          <button type="button" className="btn btn-icon absolute right-4 top-1/2 hidden -translate-y-1/2 transition-opacity duration-300 md:inline-flex" style={{ opacity: chrome ? 1 : 0 }} onClick={() => go(1)} disabled={index === count - 1 || !chrome} aria-label="Nächstes Bild">
            <ChevronRight size={18} strokeWidth={1.5} />
          </button>
        </>
      )}
    </div>,
    document.body,
  );
}
