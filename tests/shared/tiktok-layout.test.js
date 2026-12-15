import { describe, it, expect } from 'vitest';
import {
  W, H, SAFE, coverBox, randomCoverAngle, randomCardAngle, isHalfBody, promiPlacement,
  cardSize, DEFAULT_CARD, clampCard, coverFit, panFocus,
} from '../../shared/tiktok/layout.js';

function seeded(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function corners({ cx, cy, w, h, angle }) {
  const r = (angle * Math.PI) / 180;
  return [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([sx, sy]) => {
    const x = (sx * w) / 2;
    const y = (sy * h) / 2;
    return [cx + x * Math.cos(r) - y * Math.sin(r), cy + x * Math.sin(r) + y * Math.cos(r)];
  });
}

describe('Cover', () => {
  it('ist 1080 × 1920 groß', () => {
    expect([W, H]).toEqual([1080, 1920]);
  });

  it('legt den Kasten schräg in die Mitte, ganz im Bild', () => {
    const box = coverBox(-9);
    expect(box.angle).toBe(-9);
    expect(box.w).toBe(600);
    expect(box.h).toBe(820);
    for (const [x, y] of corners(box)) {
      expect(x).toBeGreaterThan(0);
      expect(x).toBeLessThan(W);
      expect(y).toBeGreaterThan(0);
      expect(y).toBeLessThan(H);
    }
  });

  it('neigt den Kasten immer zwischen 4 und 9 Grad, mal links, mal rechts', () => {
    const random = seeded(1);
    const angles = Array.from({ length: 200 }, () => randomCoverAngle(random));
    for (const a of angles) {
      expect(Math.abs(a)).toBeGreaterThanOrEqual(4);
      expect(Math.abs(a)).toBeLessThanOrEqual(9);
    }
    expect(angles.some((a) => a < 0) && angles.some((a) => a > 0)).toBe(true);
  });

  it('erkennt Halbkörper an der deckenden untersten Zeile', () => {
    expect(isHalfBody(0.3)).toBe(true);
    expect(isHalfBody(0.1)).toBe(false);
  });

  it('lässt einen Ganzkörper-Promi oben herausragen und die Füße knapp unter dem Kasten enden', () => {
    const box = coverBox(6);
    const p = promiPlacement({ box, width: 400, height: 1000, halfBody: false });
    expect(p.h).toBeCloseTo(box.h * 1.18, 0);
    expect(p.y).toBeLessThan(box.cy - box.h / 2);
    expect(p.y + p.h).toBeGreaterThan(box.cy + box.h / 2);
    expect(p.y + p.h).toBeLessThanOrEqual(H * (1 - SAFE.bottom));
    expect(p.x + p.w).toBeLessThanOrEqual(W * 0.84 + 0.5);
  });

  it('lässt einen Halbkörper bis zum unteren Bildrand reichen', () => {
    const box = coverBox(6);
    const p = promiPlacement({ box, width: 800, height: 900, halfBody: true });
    expect(p.y + p.h).toBeCloseTo(H, 5);
    expect(p.w).toBeLessThanOrEqual(W * 0.8 + 0.5);
    expect(p.x + p.w).toBeLessThanOrEqual(W * 0.84 + 0.5);
    expect(p.x).toBeGreaterThanOrEqual(W * 0.04 - 0.5);
  });

  it('verkleinert sehr breite Freisteller auf höchstens 80 % der Breite', () => {
    const p = promiPlacement({ box: coverBox(5), width: 2000, height: 1000, halfBody: false });
    expect(p.w).toBeLessThanOrEqual(W * 0.8 + 0.5);
  });
});

describe('Karte', () => {
  it('neigt sich zwischen 2 und 5 Grad', () => {
    const random = seeded(2);
    for (let i = 0; i < 200; i++) {
      const a = Math.abs(randomCardAngle(random));
      expect(a).toBeGreaterThanOrEqual(2);
      expect(a).toBeLessThanOrEqual(5);
    }
  });

  it('steht standardmäßig links unten und frei von TikToks Knöpfen und Beschreibung', () => {
    const { w, h } = cardSize();
    expect(w / W).toBeCloseTo(0.4, 2);
    expect(DEFAULT_CARD.x * W + w).toBeLessThanOrEqual(W * (1 - SAFE.right));
    expect(DEFAULT_CARD.y * H + h).toBeLessThanOrEqual(H * (1 - SAFE.bottom));
    expect(DEFAULT_CARD.y).toBeGreaterThan(0.4);
  });

  it('bleibt beim Ziehen in der sicheren Zone', () => {
    const { w, h } = cardSize();
    const far = clampCard({ x: 0.95, y: 0.99 });
    expect(far.x * W + w).toBeLessThanOrEqual(W * (1 - SAFE.right) + 0.01);
    expect(far.y * H + h).toBeLessThanOrEqual(H * (1 - SAFE.bottom) + 0.01);
    const near = clampCard({ x: -1, y: -1 });
    expect(near.x).toBeCloseTo(0.03, 5);
    expect(near.y).toBeCloseTo(0.05, 5);
    expect(clampCard({ x: 0.2, y: 0.3 })).toEqual({ x: 0.2, y: 0.3 });
  });
});

describe('Hintergrund füllend', () => {
  it('schneidet ein Querformat mit dem Fokuspunkt zu', () => {
    expect(coverFit({ imgW: 2000, imgH: 1000, focus: { x: 0.5, y: 0.5 } })).toEqual({ sx: 718.75, sy: 0, sw: 562.5, sh: 1000 });
    expect(coverFit({ imgW: 2000, imgH: 1000, focus: { x: 0, y: 0.5 } }).sx).toBe(0);
    expect(coverFit({ imgW: 2000, imgH: 1000, focus: { x: 1, y: 0.5 } }).sx).toBe(1437.5);
  });

  it('verschiebt den Ausschnitt beim Ziehen und bleibt im Bild', () => {
    const moved = panFocus({ x: 0.5, y: 0.5 }, 100, 0, { imgW: 2000, imgH: 1000 });
    expect(moved.x).toBeCloseTo(0.5 - 100 / 1.92 / 1437.5, 6);
    expect(moved.y).toBe(0.5);
    expect(panFocus({ x: 0.5, y: 0.5 }, 99999, 0, { imgW: 2000, imgH: 1000 }).x).toBe(0);
    expect(panFocus({ x: 0.5, y: 0.5 }, -99999, 0, { imgW: 2000, imgH: 1000 }).x).toBe(1);
  });
});
