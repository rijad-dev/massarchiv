// Die Leinwand: Ein Browser-Fenster in Maßarchiv, das aus der angeklickten
// Zeile wächst. Erst steht die Unterkante, dann steigt die Oberkante bis kurz
// unter den Rand (wie ein Vorhang, der hochfährt). Schließen spielt das
// rückwärts ab. Darin läuft die Seller-Seite über den Leinwand-Server.
//
// Zurück und Vor führt die Leinwand selbst (eigener Verlauf, location.replace),
// damit nie Maßarchivs eigener Verlauf springt.

import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { motion, useReducedMotion } from 'motion/react';
import { useScrollLock } from '../../app/scroll.js';
import { useWebOrigin, canvasUrl } from '../../lib/web.js';
import { parseYupooUrl } from '../../../shared/yupoo.js';
import BrowserBar from './BrowserBar.jsx';

const EASE = [0.16, 1, 0.3, 1];
const EMPTY_NAV = { stack: [], index: -1 };

// Drei Stufen des Ausschnitts: Zeile → Unterkante und Seiten stehen → ganz offen.
function keyframes(rect) {
  const vw = window.innerWidth;
  const vh = window.innerHeight;
  const m = vw < 768 ? 0 : 16;
  const radius = vw < 768 ? 0 : 22;
  const r = rect ?? { top: vh * 0.72, left: m, width: vw - 2 * m, height: 72 };
  const right = Math.max(vw - r.left - r.width, 0);
  const bottom = Math.max(vh - r.top - r.height, 0);
  return [
    `inset(${r.top}px ${right}px ${bottom}px ${r.left}px round 14px)`,
    `inset(${r.top}px ${m}px ${m}px ${m}px round ${radius}px)`,
    `inset(${m}px ${m}px ${m}px ${m}px round ${radius}px)`,
  ];
}

export default function BrowserCanvas({ target, onClose, onPage, renderStar }) {
  const { origin, error } = useWebOrigin();
  const reduce = useReducedMotion();
  const frameRef = useRef(null);
  const pendingRef = useRef(null);
  const navRef = useRef(EMPTY_NAV);
  const [nav, setNav] = useState(EMPTY_NAV);
  const [meta, setMeta] = useState(null);
  const [loading, setLoading] = useState(true);
  const [frames] = useState(() => keyframes(target.rect));
  useScrollLock(true);

  const initialSrc = useMemo(() => canvasUrl(origin, target.url), [origin, target.url]);
  const fallbackName = parseYupooUrl(target.url)?.seller ?? '';

  const navigate = useCallback((url, index = null) => {
    const win = frameRef.current?.contentWindow;
    const next = canvasUrl(origin, url);
    if (!win || !next) return;
    pendingRef.current = index;
    setLoading(true);
    try {
      win.location.replace(next);
    } catch {
      frameRef.current.src = next;
    }
  }, [origin]);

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
      if (d.type === 'key') {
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

  const motionProps = reduce
    ? { initial: { opacity: 0, clipPath: frames[2] }, animate: { opacity: 1, clipPath: frames[2] }, exit: { opacity: 0 }, transition: { duration: 0.2 } }
    : {
      initial: { clipPath: frames[0] },
      animate: { clipPath: frames, transition: { duration: 0.8, times: [0, 0.36, 1], ease: EASE } },
      exit: { clipPath: [frames[2], frames[1], frames[0]], transition: { duration: 0.6, times: [0, 0.6, 1], ease: EASE } },
    };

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
      <motion.div className="fixed inset-0 z-[65]" role="dialog" aria-modal="true" aria-label={`Seller ${meta?.sellerName ?? fallbackName}`} {...motionProps}>
        {/* Glasrahmen: helle, unscharfe Fläche mit Lichtkante oben. */}
        <div className="glass-frame absolute inset-0 flex flex-col p-2 md:inset-4 md:rounded-[22px]">
          <motion.div
            className="flex min-h-0 flex-1 flex-col"
            initial={reduce ? false : { opacity: 0, y: 10 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, transition: { duration: 0.15 } }}
            transition={{ delay: reduce ? 0 : 0.42, duration: 0.45, ease: EASE }}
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
    </>
  );
}
