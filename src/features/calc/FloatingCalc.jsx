// Schwebender Rechner: ein kleines Fenster über allen Seiten, auch über der
// Leinwand. Oben drei Reiter (Rechner, ¥ → €, € → ¥), darunter Tastenfeld oder
// Umrechner. Die Kopfzeile verschiebt das Fenster, die Ecken unten ändern die
// Größe. Beim Ziehen folgt es dem Zeiger genau; nach dem Loslassen gleitet es
// mit dem Schwung des Ziehens aus und federt an seinen Platz, über den Rand
// hinaus nur mit Reibung. Bewegt wird nur transform, ohne Unschärfe; bei
// „Bewegung reduzieren“ springt es ohne Schwung. Was hier gerechnet wird,
// landet im Verlauf der Rechner-Seite. Esc löscht die Rechnung, danach schließt
// es das Fenster.

import React, { useCallback, useEffect, useId, useRef, useState } from 'react';
import { AnimatePresence, motion, animate, useMotionValue, useReducedMotion } from 'motion/react';
import { X, History, GripHorizontal } from 'lucide-react';
import Keypad from './Keypad.jsx';
import Converter from './Converter.jsx';
import RateLine from '../haul/RateLine.jsx';
import { useCalcActions } from './history.js';
import { useCalculator, keyOf } from './useCalculator.js';
import { useFloatingCalc, clampBox, clampSize, defaultBox, TABS } from './floating.js';
import { useFxRate } from '../../lib/fx.js';
import { INITIAL } from '../../../shared/calc.js';

const TAB_LABEL = { rechner: 'Rechner', 'cny-eur': '¥ → €', 'eur-cny': '€ → ¥' };
const TAB_ARIA = { rechner: 'Rechner', 'cny-eur': 'Yuan in Euro', 'eur-cny': 'Euro in Yuan' };
const MARGIN = 12;
const FLING = 0.18;
const SETTLE = { type: 'spring', stiffness: 380, damping: 36, mass: 0.9 };
const OPEN = { duration: 0.2, ease: [0.23, 1, 0.32, 1] };

const clamp = (v, lo, hi) => Math.min(Math.max(v, lo), hi);
// Sichtbarer Bereich ohne Scrollleiste.
const viewport = () => ({ w: document.documentElement.clientWidth || window.innerWidth, h: document.documentElement.clientHeight || window.innerHeight });

// Über den Rand hinaus nur ein Drittel des Weges: Reibung statt Wand.
const rubber = (v, lo, hi) => (v < lo ? lo + (v - lo) / 3 : v > hi ? hi + (v - hi) / 3 : v);

// Rechnung und Beträge bleiben zwischen Schließen und Öffnen erhalten.
let kept = { calc: INITIAL, amounts: { 'cny-eur': '', 'eur-cny': '' } };
const keepCalc = (calc) => { kept = { ...kept, calc }; };

export default function FloatingCalc({ onOpenPage }) {
  const { open } = useFloatingCalc();
  return <AnimatePresence>{open && <CalcWindow key="rechner-fenster" onOpenPage={onOpenPage} />}</AnimatePresence>;
}

function Tabs({ tab, onTab }) {
  const id = useId();
  return (
    <div role="tablist" aria-label="Ansicht" className="grid grid-cols-3 gap-0.5 rounded-[10px] bg-canvas p-0.5">
      {TABS.map((key) => {
        const active = tab === key;
        return (
          <button
            key={key}
            type="button"
            role="tab"
            aria-selected={active}
            aria-label={TAB_ARIA[key]}
            onMouseDown={(e) => e.preventDefault()}
            onClick={() => onTab(key)}
            className={`t-mono relative h-8 rounded-[8px] text-[13px] transition-colors duration-150 ${active ? 'text-white' : 'text-ink-2 hover:text-ink'}`}
          >
            {active && <motion.span layoutId={`rechner-tab-${id}`} className="absolute inset-0 rounded-[8px] bg-ink" transition={{ type: 'spring', stiffness: 460, damping: 38 }} />}
            <span className="relative">{TAB_LABEL[key]}</span>
          </button>
        );
      })}
    </div>
  );
}

function CalcWindow({ onOpenPage }) {
  const { tab, box, hide, setTab, saveBox } = useFloatingCalc();
  const reduce = useReducedMotion();
  const actions = useCalcActions();
  const { rate } = useFxRate();
  const { calc, pressed, press, flash } = useCalculator({ initial: kept.calc, onResult: actions.add, onChange: keepCalc });
  const [amounts, setAmounts] = useState(kept.amounts);
  const [start] = useState(() => clampBox(box ?? defaultBox(viewport()), viewport()));
  const x = useMotionValue(start.x);
  const y = useMotionValue(start.y);
  const w = useMotionValue(start.w);
  const h = useMotionValue(start.h);
  const rootRef = useRef(null);
  // Wer das Fenster geöffnet hat (vor dem Fokus ins Eingabefeld gemerkt).
  const [opener] = useState(() => document.activeElement);
  const gesture = useRef(null);
  const glide = useRef([]);
  // Laufende Geste: 'move', 'sw' oder 'se'. Solange liegt eine unsichtbare
  // Fläche über der Seite, damit auch Bewegungen über iframes ankommen.
  const [active, setActive] = useState(null);
  const lifted = active === 'move';

  const save = useCallback(() => {
    saveBox({ x: Math.round(x.get()), y: Math.round(y.get()), w: Math.round(w.get()), h: Math.round(h.get()) });
  }, [saveBox, x, y, w, h]);

  const stopGlide = () => {
    glide.current.forEach((a) => a.stop());
    glide.current = [];
  };

  const bounds = () => {
    const v = viewport();
    return { minX: MARGIN, maxX: Math.max(MARGIN, v.w - w.get() - MARGIN), minY: MARGIN, maxY: Math.max(MARGIN, v.h - h.get() - MARGIN) };
  };

  // Ausgleiten mit der Geschwindigkeit beim Loslassen, Ziel im sichtbaren Bereich.
  const settle = (vx = 0, vy = 0) => {
    const b = bounds();
    const tx = clamp(x.get() + (reduce ? 0 : vx * FLING), b.minX, b.maxX);
    const ty = clamp(y.get() + (reduce ? 0 : vy * FLING), b.minY, b.maxY);
    if (reduce) {
      x.set(tx);
      y.set(ty);
      save();
      return;
    }
    const ax = animate(x, tx, { ...SETTLE, velocity: vx });
    const ay = animate(y, ty, { ...SETTLE, velocity: vy });
    glide.current = [ax, ay];
    Promise.all([ax, ay]).then(save, () => {});
  };

  // Eine Geste hört am Fenster mit und erfasst den Zeiger, damit sie weder
  // außerhalb des Griffs noch über einem iframe abreißt. Nur der erste
  // Zeiger zählt.
  const begin = (e, g) => {
    stopGlide();
    try { e.currentTarget.setPointerCapture(e.pointerId); } catch { /* geht auch ohne */ }
    gesture.current = g;
    setActive(g.kind);
    const moved = (ev) => { if (ev.pointerId === g.id) (g.kind === 'move' ? onMove : onResize)(ev); };
    const ended = (ev) => {
      if (ev.pointerId !== g.id) return;
      window.removeEventListener('pointermove', moved);
      window.removeEventListener('pointerup', ended);
      window.removeEventListener('pointercancel', ended);
      (g.kind === 'move' ? onMoveEnd : onResizeEnd)(ev);
      setActive(null);
    };
    window.addEventListener('pointermove', moved);
    window.addEventListener('pointerup', ended);
    window.addEventListener('pointercancel', ended);
  };

  // Verschieben an der Kopfzeile.
  const onMoveStart = (e) => {
    if (e.button !== 0 || gesture.current || e.target.closest('button')) return;
    begin(e, { kind: 'move', id: e.pointerId, px: e.clientX, py: e.clientY, x: x.get(), y: y.get(), samples: [{ t: e.timeStamp, x: e.clientX, y: e.clientY }] });
  };
  const onMove = (e) => {
    const g = gesture.current;
    if (!g || g.kind !== 'move') return;
    const b = bounds();
    x.set(rubber(g.x + e.clientX - g.px, b.minX, b.maxX));
    y.set(rubber(g.y + e.clientY - g.py, b.minY, b.maxY));
    g.samples.push({ t: e.timeStamp, x: e.clientX, y: e.clientY });
    if (g.samples.length > 8) g.samples.shift();
  };
  const onMoveEnd = (e) => {
    const g = gesture.current;
    if (!g || g.kind !== 'move') return;
    gesture.current = null;
    // Geschwindigkeit aus den letzten 100 ms; wer stillhält, gleitet nicht.
    const now = e.timeStamp;
    const last = g.samples[g.samples.length - 1];
    const first = g.samples.find((s) => now - s.t < 100) ?? last;
    const dt = Math.max(16, last.t - first.t);
    const still = now - last.t > 80;
    settle(still ? 0 : ((last.x - first.x) / dt) * 1000, still ? 0 : ((last.y - first.y) / dt) * 1000);
  };

  // Größe an den Ecken unten: rechts wächst nach rechts, links nach links.
  const onResizeStart = (corner) => (e) => {
    if (e.button !== 0 || gesture.current) return;
    e.stopPropagation();
    begin(e, { kind: corner, id: e.pointerId, px: e.clientX, py: e.clientY, x: x.get(), y: y.get(), w: w.get(), h: h.get() });
  };
  const onResize = (e) => {
    const g = gesture.current;
    if (!g || g.kind === 'move') return;
    const v = viewport();
    const right = g.x + g.w;
    const wanted = clampSize({ w: g.kind === 'se' ? g.w + e.clientX - g.px : g.w - (e.clientX - g.px), h: g.h + e.clientY - g.py }, v);
    const nw = g.kind === 'se' ? Math.min(wanted.w, v.w - MARGIN - g.x) : Math.min(wanted.w, right - MARGIN);
    const nh = Math.min(wanted.h, v.h - MARGIN - g.y);
    w.set(nw);
    h.set(nh);
    if (g.kind === 'sw') x.set(right - nw);
  };
  const onResizeEnd = () => {
    const g = gesture.current;
    if (!g || g.kind === 'move') return;
    gesture.current = null;
    save();
  };

  // Wird der Bildschirm kleiner, bleibt das Fenster ganz sichtbar.
  useEffect(() => {
    const onResizeWindow = () => {
      stopGlide();
      const b = clampBox({ x: x.get(), y: y.get(), w: w.get(), h: h.get() }, viewport());
      x.set(b.x);
      y.set(b.y);
      w.set(b.w);
      h.set(b.h);
    };
    window.addEventListener('resize', onResizeWindow);
    return () => window.removeEventListener('resize', onResizeWindow);
  }, [x, y, w, h]);

  // Beim Öffnen und nach jedem Reiterwechsel gleich tippen können: Der
  // Umrechner fokussiert sein Feld selbst; verschwindet das Feld, geht der
  // Fokus ans Fenster statt an die Seite.
  useEffect(() => {
    const root = rootRef.current;
    if (!root?.contains(document.activeElement)) root?.focus({ preventScroll: true });
  }, [tab]);

  // Schließen per Esc oder ×: zurück, wo man vorher war.
  const close = () => {
    if (opener instanceof HTMLElement && opener.isConnected && !opener.closest('[data-floating]')) opener.focus({ preventScroll: true });
    hide();
  };

  // Tasten gehören dem Fenster, solange es den Fokus hat: nichts dringt zur
  // Seite oder zur Leinwand durch (Esc schlösse sonst die Leinwand).
  const onKeyDown = (e) => {
    if (e.key === 'Tab') return;
    e.stopPropagation();
    if (e.key === 'Escape') {
      e.preventDefault();
      if (tab === 'rechner' && (calc.expr || calc.error)) {
        press('C');
        flash('C');
      } else {
        close();
      }
      return;
    }
    if (tab !== 'rechner') return;
    const el = e.target;
    if (['INPUT', 'TEXTAREA', 'SELECT'].includes(el.tagName)) return;
    // Hat eine Taste per Tab den Fokus, löst Enter oder Leertaste sie selbst aus.
    if ((e.key === 'Enter' || e.key === ' ') && el.tagName === 'BUTTON') return;
    const key = keyOf(e);
    if (!key) return;
    e.preventDefault();
    press(key);
    flash(key);
  };

  // Ein Klick ins Fenster holt den Fokus, damit die Tastatur hierher tippt.
  const onPointerDownCapture = (e) => {
    if (!rootRef.current?.contains(document.activeElement) && !e.target.closest('input')) rootRef.current?.focus({ preventScroll: true });
  };

  const setAmount = (direction, value) => setAmounts((a) => {
    const next = { ...a, [direction]: value };
    kept = { ...kept, amounts: next };
    return next;
  });

  const motionProps = reduce
    ? { initial: { opacity: 0 }, animate: { opacity: 1 }, exit: { opacity: 0, transition: { duration: 0.12 } } }
    : { initial: { opacity: 0, scale: 0.96 }, animate: { opacity: 1, scale: lifted ? 1.012 : 1 }, exit: { opacity: 0, scale: 0.97, transition: { duration: 0.14, ease: [0.23, 1, 0.32, 1] } } };

  return (
    <>
      {/* Während einer Geste: Fläche über allem außer dem Fenster, damit Zeiger
          über einem iframe (Leinwand) nicht verloren gehen. */}
      {active && <div aria-hidden className={`fixed inset-0 z-[89] ${active === 'move' ? 'cursor-grabbing' : active === 'se' ? 'cursor-nwse-resize' : 'cursor-nesw-resize'}`} />}
      <motion.div
        ref={rootRef}
        role="dialog"
        aria-modal="false"
        aria-label="Rechner"
        data-floating=""
        tabIndex={-1}
        onKeyDown={onKeyDown}
        onPointerDownCapture={onPointerDownCapture}
        className="fixed left-0 top-0 z-[90] outline-none will-change-transform"
        style={{ x, y, width: w, height: h }}
        transition={OPEN}
        {...motionProps}
      >
        {/* Zwei Schatten: der ruhende und einer zum Anheben, nur dessen Deckkraft ändert sich. */}
        <div aria-hidden className="pointer-events-none absolute inset-0 rounded-[18px] shadow-[0_18px_44px_-20px_rgba(11,11,11,0.38),0_0_0_1px_rgba(11,11,11,0.07)]" />
        <div aria-hidden className={`pointer-events-none absolute inset-0 rounded-[18px] shadow-[0_34px_70px_-22px_rgba(11,11,11,0.45)] transition-opacity duration-200 ${lifted ? 'opacity-100' : 'opacity-0'}`} />

        <div className="relative flex h-full flex-col overflow-hidden rounded-[18px] bg-surface px-2.5 pb-2.5">
          <div
            className={`flex h-11 shrink-0 touch-none select-none items-center gap-1 ${lifted ? 'cursor-grabbing' : 'cursor-grab'}`}
            onPointerDown={onMoveStart}
          >
            <GripHorizontal size={16} strokeWidth={1.5} className="ml-1 text-ink-3" aria-hidden />
            <span className="ml-1 flex-1 text-[14px] text-ink-2">Rechner</span>
            <button type="button" className="grid h-8 w-8 place-items-center rounded-[8px] text-ink-2 transition-colors hover:bg-canvas hover:text-ink" onClick={onOpenPage} aria-label="Verlauf auf der Rechner-Seite" title="Verlauf auf der Rechner-Seite">
              <History size={16} strokeWidth={1.5} />
            </button>
            <button type="button" className="grid h-8 w-8 place-items-center rounded-[8px] text-ink-2 transition-colors hover:bg-canvas hover:text-ink" onClick={close} aria-label="Rechner schließen" title="Schließen (Esc)">
              <X size={17} strokeWidth={1.5} />
            </button>
          </div>

          <Tabs tab={tab} onTab={setTab} />

          <div className="mt-2.5 min-h-0 flex-1 [container-type:inline-size]">
            {tab === 'rechner' ? (
              <Keypad state={calc} pressed={pressed} onPress={press} fill />
            ) : (
              <div className="flex h-full flex-col">
                <Converter key={tab} bare autoFocus direction={tab} rate={rate} value={amounts[tab]} onChange={(v) => setAmount(tab, v)} onSave={actions.add} />
                <div className="mt-auto pt-3 text-[12px] text-ink-3"><RateLine /></div>
              </div>
            )}
          </div>
        </div>

        {/* Griffe zum Ändern der Größe in den unteren Ecken. */}
        {['sw', 'se'].map((corner) => (
          <div
            key={corner}
            aria-hidden
            className={`absolute bottom-0 h-5 w-5 touch-none ${corner === 'se' ? 'right-0 cursor-nwse-resize' : 'left-0 cursor-nesw-resize'}`}
            onPointerDown={onResizeStart(corner)}
          >
            <span className={`absolute bottom-[5px] h-[7px] w-[7px] border-b-[1.5px] border-ink-3 ${corner === 'se' ? 'right-[5px] rounded-br-[3px] border-r-[1.5px]' : 'left-[5px] rounded-bl-[3px] border-l-[1.5px]'}`} />
          </div>
        ))}
      </motion.div>
    </>
  );
}
