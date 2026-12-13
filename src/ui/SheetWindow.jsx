// Fenster-Hülle für die Leinwand und das Versand-Fenster: steigt mit Feder aus
// dem angeklickten Element auf („Bending“). Solange es sich bewegt, kippt es
// perspektivisch nach hinten und wird etwas schmaler, beides folgt der
// Geschwindigkeit; am Ziel federt es flach aus. Schließen läuft zurück zum
// Ursprung. Dahinter wird die App verdunkelt, Scrollen ist gesperrt.

import React, { useEffect, useState } from 'react';
import { motion, animate, useMotionValue, useTransform, useVelocity, usePresence, useReducedMotion } from 'motion/react';
import { useScrollLock } from '../app/scroll.js';

const EASE = [0.16, 1, 0.3, 1];
const OPEN = { type: 'spring', stiffness: 150, damping: 21, mass: 1 };
const CLOSE = { type: 'spring', stiffness: 260, damping: 32, mass: 1, restDelta: 0.005 };
const clamp = (v, lo, hi) => Math.min(Math.max(v, lo), hi);

// Wo das Fenster startet: an der Oberkante des Ursprungs, so breit wie er und
// über seiner Mitte. Ohne Ursprung kommt es von unten.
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

export default function SheetWindow({ rect, label, children }) {
  const reduce = useReducedMotion();
  useScrollLock(true);

  // Ein Fortschritt von 0 (Ursprung) bis 1 (offen) mit Feder; Lage, Breite,
  // Neigung und Deckkraft hängen daran.
  const [pose] = useState(() => startPose(rect));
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

  const style = reduce
    ? { opacity }
    : { opacity, x, y, scaleX, rotateX, transformPerspective: 1400, originY: 0.6 };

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
      <motion.div className="fixed inset-0 z-[65] will-change-transform" role="dialog" aria-modal="true" aria-label={label} style={style}>
        {/* Glasrahmen: helle, unscharfe Fläche mit Lichtkante oben. */}
        <div className="glass-frame absolute inset-0 flex flex-col p-2 md:inset-4 md:rounded-[22px]">
          <motion.div
            className="flex min-h-0 flex-1 flex-col"
            initial={reduce ? false : { opacity: 0, y: 10 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ delay: reduce ? 0 : 0.22, duration: 0.45, ease: EASE }}
          >
            {children}
          </motion.div>
        </div>
      </motion.div>
    </>
  );
}
