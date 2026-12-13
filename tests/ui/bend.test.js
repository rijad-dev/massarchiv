import { describe, it, expect } from 'vitest';
import { containRect, coverCrop, fitInViewport, lerpRect, bendFromVelocity } from '../../src/ui/bend/geometry.js';
import { createSpring } from '../../src/ui/bend/spring.js';

const expectRect = (actual, expected) => {
  for (const k of ['x', 'y', 'w', 'h']) expect(actual[k]).toBeCloseTo(expected[k], 6);
};

describe('Geometrie der Bildansicht', () => {
  it('findet das sichtbare Bild in einem object-contain-Rahmen', () => {
    expect(containRect({ x: 0, y: 0, w: 400, h: 300 }, { w: 800, h: 400 })).toEqual({ x: 0, y: 50, w: 400, h: 200 });
    expect(containRect({ x: 10, y: 20, w: 300, h: 300 }, { w: 100, h: 200 })).toEqual({ x: 85, y: 20, w: 150, h: 300 });
  });

  it('schneidet bei object-cover die Textur passend zu', () => {
    const { rect, crop } = coverCrop({ x: 0, y: 0, w: 100, h: 100 }, { w: 200, h: 100 });
    expect(rect).toEqual({ x: 0, y: 0, w: 100, h: 100 });
    expect(crop).toEqual({ x: 0.25, y: 0, w: 0.5, h: 1 });
  });

  it('legt das Ziel mittig in den freien Platz, nie größer als das Original', () => {
    const vp = { w: 1440, h: 900 };
    const margins = { top: 64, right: 72, bottom: 40, left: 72 };
    expectRect(fitInViewport({ w: 1000, h: 1250 }, vp, margins), { x: 401.6, y: 64, w: 636.8, h: 796 });
    expectRect(fitInViewport({ w: 400, h: 300 }, vp, margins), { x: 520, y: 312, w: 400, h: 300 });
  });

  it('mischt Rechtecke linear, auch über das Ziel hinaus (Feder)', () => {
    const a = { x: 0, y: 0, w: 100, h: 100 };
    const b = { x: 100, y: 200, w: 300, h: 300 };
    expect(lerpRect(a, b, 0.5)).toEqual({ x: 50, y: 100, w: 200, h: 200 });
    expect(lerpRect(a, b, 1.1).x).toBeCloseTo(110);
  });

  it('biegt nur in Bewegung, quer zur Richtung, und begrenzt die Biegung', () => {
    expect(bendFromVelocity(0, 0, { w: 400, h: 500 })).toEqual({ bowH: 0, bowV: 0, tiltH: 0, tiltV: 0 });
    const up = bendFromVelocity(0, -3000, { w: 400, h: 500 });
    expect(up.tiltV).toBeGreaterThan(0);
    expect(up.bowH).toBe(0);
    const left = bendFromVelocity(-3000, 0, { w: 400, h: 500 });
    expect(left.bowH).toBeGreaterThan(0);
    expect(left.tiltV).toBe(0);
    const wild = bendFromVelocity(-1e6, -1e6, { w: 400, h: 500 });
    expect(Math.abs(wild.bowH)).toBeLessThanOrEqual(0.18 * 500);
    expect(Math.abs(wild.tiltV)).toBeLessThanOrEqual(0.22 * 500);
  });
});

describe('Feder', () => {
  const run = (spring, seconds = 3) => {
    const trace = [];
    for (let t = 0; t < seconds; t += 1 / 120) trace.push(spring.step(1 / 120));
    return trace;
  };

  it('kommt am Ziel an und meldet dann Ruhe', () => {
    const s = createSpring({ from: 0, to: 1, stiffness: 170, damping: 20 });
    const trace = run(s);
    const last = trace.at(-1);
    expect(last.value).toBeCloseTo(1, 3);
    expect(last.done).toBe(true);
  });

  it('schwingt leicht über, wenn sie nicht voll gedämpft ist', () => {
    const s = createSpring({ from: 0, to: 1, stiffness: 170, damping: 14 });
    expect(Math.max(...run(s).map((x) => x.value))).toBeGreaterThan(1.01);
  });

  it('übernimmt eine Anfangsgeschwindigkeit (Wischen) und lässt sich umlenken', () => {
    const s = createSpring({ from: 0, to: 0, velocity: 2, stiffness: 170, damping: 20 });
    expect(s.step(1 / 60).value).toBeGreaterThan(0);
    s.retarget(-1);
    const last = run(s).at(-1);
    expect(last.value).toBeCloseTo(-1, 3);
  });
});
