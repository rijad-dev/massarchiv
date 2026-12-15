// Geometrie der TikTok-Folien (1080 × 1920), rein rechnend, damit Vorschau und
// Export dasselbe zeichnen.
//
// TikTok legt im Feed Knöpfe an den rechten Rand (gut 15 %) und die
// Beschreibung über das untere Fünftel. Karte und Promi bleiben deshalb
// standardmäßig außerhalb; oben links bleibt auf dem Cover Platz für den Titel,
// der in TikTok dazukommt.

export const W = 1080;
export const H = 1920;
export const SAFE = { right: 0.15, bottom: 0.2 };

const BOX = { w: 600, h: 820, cx: 0.55 * W, cy: 0.56 * H };
const PROMI_SCALE = 1.18;
const PROMI_MAX_W = 0.8 * W;
const PROMI_RIGHT = 0.84 * W;
const PROMI_LEFT = 0.04 * W;
const FEET_BELOW = 0.015 * H;
const HEAD_ABOVE = 0.06 * H;

// Karte: Kopfzeile, quadratisches Produktfoto, darunter Preis und Titel.
export const CARD = { w: 432, pad: 20, header: 64, info: 132 };
export const DEFAULT_CARD = { x: 0.06, y: 0.47 };
const CARD_MIN = { x: 0.03, y: 0.05 };

const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));
const sign = (random) => (random() < 0.5 ? -1 : 1);

export function coverBox(angle) {
  return { ...BOX, angle };
}

export const randomCoverAngle = (random = Math.random) => sign(random) * (4 + random() * 5);
export const randomCardAngle = (random = Math.random) => sign(random) * (2 + random() * 3);

// Anteil deckender Pixel in der untersten Zeile des Freistellers.
export const isHalfBody = (bottomCoverage) => bottomCoverage > 0.25;

// Lage des Freistellers (ungedreht, in Bildpunkten). Ganzkörper ragen oben aus
// dem Kasten und enden knapp unter ihm; Halbkörper reichen bis zum unteren
// Rand, damit keine Schnittkante mitten im Bild steht.
export function promiPlacement({ box, width, height, halfBody }) {
  const top = box.cy - box.h / 2;
  const bottom = box.cy + box.h / 2;
  let scale = halfBody ? (H - (top - HEAD_ABOVE)) / height : (box.h * PROMI_SCALE) / height;
  if (width * scale > PROMI_MAX_W) scale = PROMI_MAX_W / width;
  const w = width * scale;
  const h = height * scale;
  const y = halfBody ? H - h : bottom + FEET_BELOW - h;
  const x = clamp(box.cx - w / 2, PROMI_LEFT, PROMI_RIGHT - w);
  return { x, y, w, h };
}

export function cardSize() {
  const photo = CARD.w - 2 * CARD.pad;
  return { w: CARD.w, h: CARD.header + photo + CARD.info, photo };
}

// Lage der Karte als Anteil von Breite und Höhe (linke obere Ecke).
export function clampCard({ x, y }) {
  const { w, h } = cardSize();
  return {
    x: clamp(Number(x) || 0, CARD_MIN.x, (W * (1 - SAFE.right) - w) / W),
    y: clamp(Number(y) || 0, CARD_MIN.y, (H * (1 - SAFE.bottom) - h) / H),
  };
}

const fill = (imgW, imgH) => Math.max(W / imgW, H / imgH);

// Ausschnitt eines Fotos, das die Folie füllt, verschoben nach dem Fokuspunkt.
export function coverFit({ imgW, imgH, focus = { x: 0.5, y: 0.5 } }) {
  const scale = fill(imgW, imgH);
  const sw = W / scale;
  const sh = H / scale;
  return { sx: (imgW - sw) * clamp(focus.x, 0, 1), sy: (imgH - sh) * clamp(focus.y, 0, 1), sw, sh };
}

// Fokuspunkt nach einem Zug um dx/dy Bildpunkte der Folie.
export function panFocus(focus, dx, dy, { imgW, imgH }) {
  const scale = fill(imgW, imgH);
  const spareX = imgW - W / scale;
  const spareY = imgH - H / scale;
  return {
    x: spareX > 0 ? clamp(focus.x - dx / scale / spareX, 0, 1) : focus.x,
    y: spareY > 0 ? clamp(focus.y - dy / scale / spareY, 0, 1) : focus.y,
  };
}
