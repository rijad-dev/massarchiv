// Die Leinwand: Ein Browser-Fenster in Maßarchiv, das mit Feder aus der
// angeklickten Zeile aufsteigt („Bending“). Solange es sich bewegt, kippt es
// perspektivisch nach hinten und wird etwas schmaler, beides folgt der
// Geschwindigkeit; am Ziel federt es flach aus. Schließen läuft zurück in die
// Zeile. Darin läuft die Seller-Seite über den Leinwand-Server; ein Klick auf
// ein Albumfoto öffnet die Bildansicht.
//
// Zurück und Vor führt die Leinwand selbst (eigener Verlauf, location.replace),
// damit nie Maßarchivs eigener Verlauf springt.

import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { motion, animate, useMotionValue, useTransform, useVelocity, usePresence, useReducedMotion } from 'motion/react';
import { useScrollLock } from '../../app/scroll.js';
import { useWebOrigin, canvasUrl, photoUrl } from '../../lib/web.js';
import { parseYupooUrl, photoVariant } from '../../../shared/yupoo.js';
import Lightbox from '../../ui/Lightbox.jsx';
import BrowserBar from './BrowserBar.jsx';
import { canvasPhotos, readPhotoClick } from './canvasPhoto.js';

const EASE = [0.16, 1, 0.3, 1];
const EMPTY_NAV = { stack: [], index: -1 };
const OPEN = { type: 'spring', stiffness: 150, damping: 21, mass: 1 };
const CLOSE = { type: 'spring', stiffness: 260, damping: 32, mass: 1, restDelta: 0.005 };
const clamp = (v, lo, hi) => Math.min(Math.max(v, lo), hi);

// Wo das Fenster startet: an der Oberkante der Zeile, so breit wie sie und
// über ihrer Mitte. Ohne Zeile kommt es von unten.
function startPose(rect) {
  const vw = window.innerWidth;
  const vh = window.innerHeight;
  const m = vw < 768 ? 0 : 16;
  const width = vw - 2 * m;
  if (!rect) return { y: vh * 0.6, x: 0, scaleX: 0.9 };
  return {
    y: clamp(rect.top - m, vh * 0.3, vh),
    x: clamp(rect.left + rect.width / 2 - vw / 2, -vw / 2, vw / 2),
    scaleX: clamp(rect.width / width, 0.25, 1),
  };
}

export default function BrowserCanvas({ target, onClose, onPage, renderStar }) {
  const { origin, key, error } = useWebOrigin({ fresh: true });
  const reduce = useReducedMotion();
  const frameRef = useRef(null);
  const pendingRef = useRef(null);
  const navRef = useRef(EMPTY_NAV);
  const [nav, setNav] = useState(EMPTY_NAV);
  const [meta, setMeta] = useState(null);
  const [loading, setLoading] = useState(true);
  const [viewer, setViewer] = useState(null);
  const metaRef = useRef(null);
  const viewerRef = useRef(null);
  useEffect(() => { viewerRef.current = viewer; }, [viewer]);
  useScrollLock(true);

  // Bewegung: ein Fortschritt von 0 (Zeile) bis 1 (offen) mit Feder; Lage,
  // Breite, Neigung und Deckkraft hängen daran.
  const [pose] = useState(() => startPose(target.rect));
  const [isPresent, safeToRemove] = usePresence();
  const progress = useMotionValue(0);
  const y = useTransform(progress, [0, 1], [pose.y, 0], { clamp: false });
  const x = useTransform(progress, [0, 1], [pose.x, 0], { clamp: false });
  const grow = useTransform(progress, [0, 1], [pose.scaleX, 1], { clamp: false });
  const vy = useVelocity(y);
  const rotateX = useTransform(vy, (v) => clamp(-v / 230, -16, 16));
  const scaleX = useTransform([grow, vy], ([g, v]) => g * (1 - Math.min(Math.abs(v) / 5000, 1) * 0.05));
  const opacity = useTransform(progress, [0, 0.12, 1], [0, 1, 1]);

  useEffect(() => {
    if (!isPresent) return undefined;
    const a = animate(progress, 1, reduce ? { duration: 0.2 } : OPEN);
    return () => a.stop();
  }, [isPresent, progress, reduce]);
  useEffect(() => {
    if (isPresent) return undefined;
    const a = animate(progress, 0, reduce ? { duration: 0.15 } : CLOSE);
    a.then(() => safeToRemove?.());
    return () => a.stop();
  }, [isPresent, progress, reduce, safeToRemove]);

  const initialSrc = useMemo(() => canvasUrl(origin, target.url, key), [origin, key, target.url]);
  const fallbackName = parseYupooUrl(target.url)?.seller ?? '';

  const navigate = useCallback((url, index = null) => {
    const win = frameRef.current?.contentWindow;
    const next = canvasUrl(origin, url, key);
    if (!win || !next) return;
    pendingRef.current = index;
    setLoading(true);
    try {
      win.location.replace(next);
    } catch {
      frameRef.current.src = next;
    }
  }, [origin, key]);

  const back = useCallback(() => {
    const n = navRef.current;
    if (n.index > 0) navigate(n.stack[n.index - 1], n.index - 1);
  }, [navigate]);
  const forward = useCallback(() => {
    const n = navRef.current;
    if (n.index < n.stack.length - 1) navigate(n.stack[n.index + 1], n.index + 1);
  }, [navigate]);
  const reload = () => {
    const n = navRef.current;
    navigate(n.stack[n.index] ?? target.url, Math.max(n.index, 0));
  };
  const search = (q) => {
    const seller = meta?.seller ?? fallbackName;
    if (seller) navigate(`https://${seller}.x.yupoo.com/search/album?uid=1&q=${encodeURIComponent(q)}`);
  };

  useEffect(() => {
    const onMessage = (e) => {
      const d = e.data;
      if (!frameRef.current || e.source !== frameRef.current.contentWindow || d?.source !== 'massarchiv-web') return;
      if (d.type === 'leaving') setLoading(true);
      if (d.type === 'page') {
        const m = d.meta && typeof d.meta === 'object' ? d.meta : {};
        setLoading(false);
        setMeta(m);
        metaRef.current = m;
        const n = navRef.current;
        let next = n;
        if (pendingRef.current !== null) next = { ...n, index: pendingRef.current };
        else if (typeof m.url === 'string' && n.stack[n.index] !== m.url) {
          const stack = [...n.stack.slice(0, n.index + 1), m.url].slice(-60);
          next = { stack, index: stack.length - 1 };
        }
        pendingRef.current = null;
        navRef.current = next;
        setNav(next);
        onPage?.(m);
      }
      if (d.type === 'photo' && !viewerRef.current) {
        const photos = canvasPhotos(metaRef.current);
        const r = frameRef.current.getBoundingClientRect();
        const hit = readPhotoClick(d, photos, { x: r.left, y: r.top, w: r.width, h: r.height });
        if (hit) setViewer({ photos, index: hit.index, rect: hit.rect });
      }
      // Die Bildansicht hat eigene Tasten.
      if (d.type === 'key' && !viewerRef.current) {
        if (d.key === 'Escape') onClose();
        else if (d.alt && d.key === 'ArrowLeft') back();
        else if (d.alt && d.key === 'ArrowRight') forward();
      }
    };
    const onKey = (e) => {
      if (e.key === 'Escape') { e.preventDefault(); onClose(); }
      if (e.altKey && e.key === 'ArrowLeft') { e.preventDefault(); back(); }
      if (e.altKey && e.key === 'ArrowRight') { e.preventDefault(); forward(); }
    };
    window.addEventListener('message', onMessage);
    document.addEventListener('keydown', onKey);
    return () => {
      window.removeEventListener('message', onMessage);
      document.removeEventListener('keydown', onKey);
    };
  }, [onClose, onPage, back, forward]);

  const style = reduce
    ? { opacity }
    : { opacity, x, y, scaleX, rotateX, transformPerspective: 1400, originY: 0.6 };

  const viewerImages = useMemo(() => (viewer
    ? viewer.photos.map((p) => ({ src: photoUrl(origin, p, key), preview: photoUrl(origin, photoVariant(p, 'medium'), key), cors: true }))
    : []), [viewer, origin, key]);

  return (
    <>
      <motion.div
        aria-hidden
        className="fixed inset-0 z-[64] bg-[rgba(11,11,11,0.32)] backdrop-blur-[6px]"
        initial={{ opacity: 0 }}
        animate={{ opacity: 1 }}
        exit={{ opacity: 0 }}
        transition={{ duration: 0.4 }}
      />
      <motion.div className="fixed inset-0 z-[65] will-change-transform" role="dialog" aria-modal="true" aria-label={`Seller ${meta?.sellerName ?? fallbackName}`} style={style}>
        {/* Glasrahmen: helle, unscharfe Fläche mit Lichtkante oben. */}
        <div className="glass-frame absolute inset-0 flex flex-col p-2 md:inset-4 md:rounded-[22px]">
          <motion.div
            className="flex min-h-0 flex-1 flex-col"
            initial={reduce ? false : { opacity: 0, y: 10 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ delay: reduce ? 0 : 0.22, duration: 0.45, ease: EASE }}
          >
            <BrowserBar
              meta={meta}
              fallbackName={fallbackName}
              loading={loading}
              canBack={nav.index > 0}
              canForward={nav.index < nav.stack.length - 1}
              onClose={onClose}
              onBack={back}
              onForward={forward}
              onReload={reload}
              onSearch={search}
              externalUrl={meta?.url ?? target.url}
              star={renderStar ? renderStar(meta) : null}
            />
            <div className="relative min-h-0 flex-1 overflow-hidden rounded-[14px] bg-surface shadow-[0_1px_0_rgba(255,255,255,0.8),0_0_0_1px_rgba(11,11,11,0.06)]">
              {error && <p className="p-6 text-[15px] text-tight">Die Seller-Ansicht ist nicht erreichbar. Läuft Maßarchiv vollständig? ({error.message})</p>}
              {initialSrc && (
                <iframe
                  ref={frameRef}
                  src={initialSrc}
                  title="Seller-Seite"
                  sandbox="allow-scripts allow-forms allow-popups allow-popups-to-escape-sandbox"
                  referrerPolicy="no-referrer"
                  className="absolute inset-0 h-full w-full border-0 bg-white"
                  onLoad={() => setLoading(false)}
                />
              )}
            </div>
          </motion.div>
        </div>
      </motion.div>
      {viewer && <Lightbox images={viewerImages} startIndex={viewer.index} origin={{ rect: viewer.rect }} onClose={() => setViewer(null)} />}
    </>
  );
}
