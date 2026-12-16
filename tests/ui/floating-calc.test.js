import { describe, it, expect } from 'vitest';
import { clampSize, clampBox, defaultBox, readStored, MIN_SIZE, MAX_SIZE, DEFAULT_SIZE } from '../../src/features/calc/floating.js';
import { keyOf } from '../../src/features/calc/useCalculator.js';

const desktop = { w: 1440, h: 900 };
const phone = { w: 390, h: 700 };

describe('Schwebender Rechner: Lage und Größe', () => {
  it('hält die Größe zwischen Mindest- und Höchstmaß und im Bildschirm', () => {
    expect(clampSize({ w: 100, h: 100 }, desktop)).toEqual(MIN_SIZE);
    expect(clampSize({ w: 5000, h: 5000 }, desktop)).toEqual(MAX_SIZE);
    expect(clampSize({ w: 5000, h: 5000 }, phone)).toEqual({ w: phone.w - 24, h: phone.h - 24 });
    expect(clampSize({ w: 333.4, h: 501.6 }, desktop)).toEqual({ w: 333, h: 502 });
  });

  it('schiebt das Fenster ganz in den sichtbaren Bereich, mit Rand', () => {
    expect(clampBox({ x: -50, y: -50, w: 320, h: 480 }, desktop)).toEqual({ x: 12, y: 12, w: 320, h: 480 });
    expect(clampBox({ x: 2000, y: 2000, w: 320, h: 480 }, desktop)).toEqual({ x: 1440 - 320 - 12, y: 900 - 480 - 12, w: 320, h: 480 });
    expect(clampBox({ x: 500, y: 200, w: 320, h: 480 }, desktop)).toEqual({ x: 500, y: 200, w: 320, h: 480 });
  });

  it('startet rechts oben unter der Kopfzeile, auf dem Handy so groß wie möglich', () => {
    const box = defaultBox(desktop);
    expect(box).toMatchObject({ w: DEFAULT_SIZE.w, h: DEFAULT_SIZE.h, y: 76 });
    expect(box.x + box.w).toBe(desktop.w - 24);
    const small = defaultBox(phone);
    expect(small.x).toBeGreaterThanOrEqual(12);
    expect(small.x + small.w).toBeLessThanOrEqual(phone.w - 12);
  });

  it('liest den gespeicherten Stand und verwirft Unbrauchbares still', () => {
    expect(readStored(JSON.stringify({ box: { x: 1, y: 2, w: 300, h: 450 }, tab: 'cny-eur' }))).toEqual({ box: { x: 1, y: 2, w: 300, h: 450 }, tab: 'cny-eur' });
    expect(readStored(JSON.stringify({ box: { x: 1, y: 'zwei', w: 300, h: 450 }, tab: 'fremd' }))).toEqual({ box: null, tab: 'rechner' });
    expect(readStored('{kaputt')).toEqual({ box: null, tab: 'rechner' });
    expect(readStored(null)).toEqual({ box: null, tab: 'rechner' });
  });
});

describe('Tasten des Rechners', () => {
  const ev = (key, mods = {}) => ({ key, ctrlKey: false, metaKey: false, altKey: false, ...mods });

  it('ordnet Ziffern, Operatoren und Befehle zu', () => {
    expect(keyOf(ev('7'))).toBe('7');
    expect(keyOf(ev('*'))).toBe('×');
    expect(keyOf(ev('-'))).toBe('−');
    expect(keyOf(ev('.'))).toBe(',');
    expect(keyOf(ev('Enter'))).toBe('=');
    expect(keyOf(ev('Backspace'))).toBe('⌫');
    expect(keyOf(ev('Escape'))).toBe('C');
  });

  it('lässt Kürzel mit Strg, Alt oder Cmd und fremde Tasten durch', () => {
    expect(keyOf(ev('c', { ctrlKey: true }))).toBeNull();
    expect(keyOf(ev('7', { altKey: true }))).toBeNull();
    expect(keyOf(ev('v', { metaKey: true }))).toBeNull();
    expect(keyOf(ev('n'))).toBeNull();
    expect(keyOf(ev('ArrowLeft'))).toBeNull();
  });
});
