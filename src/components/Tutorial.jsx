import React, { useState, useEffect, useRef } from 'react';
import { X, ChevronLeft, ChevronRight, GraduationCap, Check } from 'lucide-react';
import { TUTORIAL_STEPS } from '../utils/tutorialSteps';

// Einführungs-Tour mit Spotlight: hebt das echte Bedienelement hervor
// (data-tour-Attribut) und erklärt es im Panel darunter bzw. darüber.
//
// Robustheit: Fehlt das Zielelement — etwa die Karten-Liste in einer noch
// leeren Garderobe —, wird der Schritt zentriert ohne Spotlight gezeigt. Ein
// fehlendes Ziel darf die Tour nie abbrechen.

const SPOTLIGHT_PADDING = 6;

function prefersReducedMotion() {
  return typeof window.matchMedia === 'function'
    && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
}

export default function Tutorial({ steps = TUTORIAL_STEPS, onTabChange, onFinish }) {
  const [index, setIndex] = useState(0);
  const [rect, setRect] = useState(null);
  const panelRef = useRef(null);

  const step = steps[index] || null;
  const isLast = index >= steps.length - 1;

  // onTabChange/onFinish kommen bei jedem Parent-Render neu herein. Über Refs
  // gehalten, damit die Effekte unten nicht bei jedem Render neu laufen (sonst
  // springt der Spotlight und der Fokus geht verloren — siehe Modal.jsx).
  const callbacksRef = useRef({ onTabChange, onFinish });
  useEffect(() => { callbacksRef.current = { onTabChange, onFinish }; });

  const finish = () => callbacksRef.current.onFinish?.();

  // 1. Passenden Tab aktivieren, bevor das Ziel gesucht wird.
  const stepTab = step ? step.tab : null;
  useEffect(() => {
    if (stepTab) callbacksRef.current.onTabChange?.(stepTab);
  }, [stepTab]);

  // 2. Ziel suchen, in den sichtbaren Bereich scrollen und vermessen.
  useEffect(() => {
    const selector = step && step.target ? `[data-tour="${step.target}"]` : null;

    const measure = () => {
      const el = selector ? document.querySelector(selector) : null;
      if (!el) { setRect(null); return; }
      const r = el.getBoundingClientRect();
      if (r.width === 0 && r.height === 0) { setRect(null); return; }
      setRect({ top: r.top, left: r.left, width: r.width, height: r.height });
    };

    const el = selector ? document.querySelector(selector) : null;
    el?.scrollIntoView({ block: 'center', behavior: prefersReducedMotion() ? 'auto' : 'smooth' });

    const frame = requestAnimationFrame(measure);
    // Nach Tab-Wechsel und weichem Scrollen noch einmal nachmessen.
    const timer = setTimeout(measure, 400);
    window.addEventListener('resize', measure);
    window.addEventListener('scroll', measure, true);
    return () => {
      cancelAnimationFrame(frame);
      clearTimeout(timer);
      window.removeEventListener('resize', measure);
      window.removeEventListener('scroll', measure, true);
    };
  }, [step]);

  // 3. Fokus bei jedem Schritt ins Panel holen und dort halten (Tab-Falle),
  //    damit die Tour vollständig mit der Tastatur bedienbar bleibt.
  useEffect(() => {
    panelRef.current?.focus();
  }, [index]);

  useEffect(() => {
    const onKeyDown = (e) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        finish();
        return;
      }
      if (e.key === 'Tab') {
        const panel = panelRef.current;
        if (!panel) return;
        const focusables = Array.from(
          panel.querySelectorAll('button:not([disabled]), [tabindex]:not([tabindex="-1"])')
        ).filter(el => el.getClientRects().length > 0);
        if (focusables.length === 0) return;
        const first = focusables[0];
        const last = focusables[focusables.length - 1];
        if (e.shiftKey && (document.activeElement === first || document.activeElement === panel)) {
          e.preventDefault();
          last.focus();
        } else if (!e.shiftKey && document.activeElement === last) {
          e.preventDefault();
          first.focus();
        }
        return;
      }
      // Pfeiltasten nur auswerten, wenn nicht gerade in einem Eingabefeld getippt wird.
      const tag = document.activeElement?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;
      if (e.key === 'ArrowRight') {
        e.preventDefault();
        if (index >= steps.length - 1) finish();
        else setIndex(i => i + 1);
      } else if (e.key === 'ArrowLeft') {
        e.preventDefault();
        setIndex(i => Math.max(0, i - 1));
      }
    };
    document.addEventListener('keydown', onKeyDown, true);
    return () => document.removeEventListener('keydown', onKeyDown, true);
  }, [index, steps.length]);

  if (!step) return null;

  const next = () => (isLast ? finish() : setIndex(i => i + 1));
  const back = () => setIndex(i => Math.max(0, i - 1));

  // Panel dorthin, wo der Spotlight nicht ist: liegt das Ziel im unteren
  // Bildschirmdrittel, wandert das Panel nach oben — sonst bleibt es unten.
  const targetIsLow = rect ? rect.top + rect.height > window.innerHeight * 0.55 : false;
  const panelPosition = rect
    ? (targetIsLow ? { top: 24 } : { bottom: 24 })
    : { top: '50%', transform: 'translate(-50%, -50%)' };

  return (
    <>
      {/* Abdunkeln + Klicks abfangen: während der Tour steuert sie die Ansicht. */}
      {rect ? (
        <div
          className="fixed z-[68] pointer-events-none rounded-sm"
          style={{
            top: rect.top - SPOTLIGHT_PADDING,
            left: rect.left - SPOTLIGHT_PADDING,
            width: rect.width + SPOTLIGHT_PADDING * 2,
            height: rect.height + SPOTLIGHT_PADDING * 2,
            boxShadow: '0 0 0 9999px rgba(34,31,26,0.55)',
            border: '2px solid #C9971F',
          }}
        />
      ) : (
        <div className="fixed inset-0 z-[68] pointer-events-none" style={{ background: 'rgba(34,31,26,0.55)' }} />
      )}
      <div className="fixed inset-0 z-[69]" aria-hidden="true" />

      <div
        ref={panelRef}
        role="dialog"
        aria-modal="true"
        aria-label="Einführung ins Maßarchiv"
        tabIndex={-1}
        className="fixed z-[70] left-1/2 -translate-x-1/2 w-[min(560px,calc(100vw-2rem))] sm-bg-paper border sm-border-graph rounded-sm shadow-xl outline-none animate-scale-up"
        style={panelPosition}
      >
        <div className="flex items-center justify-between gap-2 px-4 py-2.5 border-b sm-border-graph sm-bg-card">
          <div className="flex items-center gap-2 min-w-0">
            <GraduationCap size={15} className="sm-text-tape shrink-0" />
            <span className="sm-font-label uppercase tracking-wide text-xs font-semibold sm-text-ink truncate">
              {step.section}
            </span>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <span className="sm-font-mono text-[11px] sm-text-ink-60">
              {index + 1} / {steps.length}
            </span>
            <button onClick={finish} className="sm-icon-btn p-0.5" type="button" aria-label="Tutorial beenden">
              <X size={16} />
            </button>
          </div>
        </div>

        <div className="px-4 py-3.5 space-y-1.5" aria-live="polite">
          <h2 className="sm-font-label uppercase tracking-wide text-sm font-bold sm-text-ink">{step.title}</h2>
          <p className="text-sm sm-text-ink-60 leading-relaxed">{step.body}</p>
        </div>

        {/* Fortschrittsbalken (rein dekorativ — die Zählung steht oben als Text) */}
        <div className="px-4" aria-hidden="true">
          <div className="h-1 w-full bg-black/10 rounded-sm overflow-hidden">
            <div
              className="h-full bg-[#C9971F] transition-all"
              style={{ width: `${((index + 1) / steps.length) * 100}%` }}
            />
          </div>
        </div>

        <div className="flex items-center justify-between gap-2 px-4 py-3">
          <button onClick={finish} className="sm-btn-ghost text-xs" type="button">
            Überspringen
          </button>
          <div className="flex items-center gap-2">
            <button
              onClick={back}
              disabled={index === 0}
              className="sm-btn-ghost text-xs flex items-center gap-1"
              type="button"
            >
              <ChevronLeft size={14} /> Zurück
            </button>
            <button onClick={next} className="sm-btn-primary text-xs flex items-center gap-1" type="button">
              {isLast ? <><Check size={14} /> Fertig</> : <>Weiter <ChevronRight size={14} /></>}
            </button>
          </div>
        </div>
      </div>
    </>
  );
}
