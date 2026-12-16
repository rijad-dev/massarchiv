// Schwebender Rechner: ob er offen ist, welcher Reiter, wo er steht und wie
// groß er ist. Eine Quelle für Menü, Leinwand und das Fenster selbst. Lage,
// Größe und Reiter bleiben im Browser gespeichert, offen oder zu nicht.

import { useSyncExternalStore } from 'react';

const KEY = 'massarchiv.rechner-fenster';
export const MIN_SIZE = { w: 272, h: 404 };
export const MAX_SIZE = { w: 560, h: 840 };
export const DEFAULT_SIZE = { w: 320, h: 488 };
export const TABS = ['rechner', 'cny-eur', 'eur-cny'];
const MARGIN = 12;
const TOP = 76;

const clamp = (v, lo, hi) => Math.min(Math.max(v, lo), hi);

// Größe in die Grenzen und höchstens so groß wie der sichtbare Bereich.
export function clampSize({ w, h }, viewport) {
  const maxW = Math.max(MIN_SIZE.w, Math.min(MAX_SIZE.w, viewport.w - 2 * MARGIN));
  const maxH = Math.max(MIN_SIZE.h, Math.min(MAX_SIZE.h, viewport.h - 2 * MARGIN));
  return { w: Math.round(clamp(w, MIN_SIZE.w, maxW)), h: Math.round(clamp(h, MIN_SIZE.h, maxH)) };
}

// Lage so, dass das ganze Fenster sichtbar bleibt (mit etwas Rand).
export function clampBox(box, viewport) {
  const { w, h } = clampSize(box, viewport);
  const x = clamp(box.x, MARGIN, Math.max(MARGIN, viewport.w - w - MARGIN));
  const y = clamp(box.y, MARGIN, Math.max(MARGIN, viewport.h - h - MARGIN));
  return { x: Math.round(x), y: Math.round(y), w, h };
}

// Erster Platz: rechts oben, unter der Kopfzeile.
export function defaultBox(viewport) {
  const size = clampSize(DEFAULT_SIZE, viewport);
  return clampBox({ ...size, x: viewport.w - size.w - 24, y: TOP }, viewport);
}

// Gespeicherten Stand prüfen; Unbrauchbares fällt still weg.
export function readStored(raw) {
  try {
    const v = JSON.parse(raw ?? 'null');
    const num = (n) => typeof n === 'number' && Number.isFinite(n);
    const box = v?.box && ['x', 'y', 'w', 'h'].every((k) => num(v.box[k])) ? { x: v.box.x, y: v.box.y, w: v.box.w, h: v.box.h } : null;
    return { box, tab: TABS.includes(v?.tab) ? v.tab : 'rechner' };
  } catch {
    return { box: null, tab: 'rechner' };
  }
}

const storage = () => {
  try { return window.localStorage; } catch { return null; }
};

let state = { open: false, ...readStored(storage()?.getItem(KEY)) };
const listeners = new Set();

function set(patch) {
  state = { ...state, ...patch };
  if ('box' in patch || 'tab' in patch) {
    try { storage()?.setItem(KEY, JSON.stringify({ box: state.box, tab: state.tab })); } catch { /* nur Komfort */ }
  }
  listeners.forEach((fn) => fn());
}

const subscribe = (fn) => {
  listeners.add(fn);
  return () => listeners.delete(fn);
};

export const floatingCalc = {
  show: () => set({ open: true }),
  hide: () => set({ open: false }),
  toggle: () => set({ open: !state.open }),
  setTab: (tab) => { if (TABS.includes(tab)) set({ tab }); },
  saveBox: (box) => set({ box }),
};

export function useFloatingCalc() {
  const snap = useSyncExternalStore(subscribe, () => state);
  return { ...snap, ...floatingCalc };
}
