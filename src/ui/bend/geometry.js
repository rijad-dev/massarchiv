// Geometrie der Bildansicht, ohne DOM: wo ein Bild sichtbar ist, wohin es
// fliegt und wie stark es sich dabei biegt. Rechtecke sind { x, y, w, h } in
// CSS-Pixeln.

const nz = (v) => (v === 0 ? 0 : v);

// Sichtbares Bild in einem Rahmen mit object-fit: contain (zentriert).
export function containRect(box, natural) {
  const scale = Math.min(box.w / natural.w, box.h / natural.h);
  const w = natural.w * scale;
  const h = natural.h * scale;
  return { x: box.x + (box.w - w) / 2, y: box.y + (box.h - h) / 2, w, h };
}

// object-fit: cover füllt den Rahmen; die Textur wird dafür zugeschnitten.
// crop ist der sichtbare Ausschnitt des Bildes in 0..1.
export function coverCrop(box, natural) {
  const boxRatio = box.w / box.h;
  const imgRatio = natural.w / natural.h;
  if (imgRatio > boxRatio) {
    const w = boxRatio / imgRatio;
    return { rect: { ...box }, crop: { x: (1 - w) / 2, y: 0, w, h: 1 } };
  }
  const h = imgRatio / boxRatio;
  return { rect: { ...box }, crop: { x: 0, y: (1 - h) / 2, w: 1, h } };
}

// Ziel in der Bildansicht: so groß wie möglich im freien Platz, aber nie
// größer als das Original (sonst wird es unscharf), mittig.
export function fitInViewport(natural, viewport, margins) {
  const box = {
    x: margins.left,
    y: margins.top,
    w: Math.max(1, viewport.w - margins.left - margins.right),
    h: Math.max(1, viewport.h - margins.top - margins.bottom),
  };
  const scale = Math.min(1, box.w / natural.w, box.h / natural.h);
  const w = natural.w * scale;
  const h = natural.h * scale;
  return { x: box.x + (box.w - w) / 2, y: box.y + (box.h - h) / 2, w, h };
}

export function lerpRect(a, b, t) {
  return { x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t, w: a.w + (b.w - a.w) * t, h: a.h + (b.h - a.h) * t };
}

// Ab dieser Geschwindigkeit (px/s) ist die Biegung voll ausgeschlagen.
const FULL_SPEED = 4000;
const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));

// Biegung aus der Bewegung, in px Tiefe (zum Betrachter positiv):
// bowH wölbt bei seitlicher Bewegung (die Kanten links und rechts werden rund),
// tiltV kippt beim Steigen die Oberkante weg (oben schmaler), bowV und tiltH
// sind die kleineren Gegenstücke. In Ruhe ist alles 0, das Bild liegt flach.
export function bendFromVelocity(vx, vy, size) {
  const L = Math.max(size.w, size.h);
  const sx = clamp(vx / FULL_SPEED, -1, 1);
  const sy = clamp(vy / FULL_SPEED, -1, 1);
  return {
    bowH: nz(Math.abs(sx) * 0.18 * L),
    bowV: nz(Math.abs(sy) * 0.06 * L),
    tiltH: nz(-sx * 0.1 * L),
    tiltV: nz(-sy * 0.22 * L),
  };
}
