// Zeichnet TikTok-Folien (1080 × 1920) auf einen Canvas. Vorschau und Export
// nutzen dieselben Funktionen, nur der Maßstab unterscheidet sich. Bilder
// kommen per fetch von der eigenen Herkunft, damit der Canvas exportierbar
// bleibt.

import { W, H, CARD, coverBox, promiPlacement, isHalfBody, cardSize, coverFit } from '../../../shared/tiktok/layout.js';
import { SHOP_STYLE, formatPrice } from './logic.js';

const SANS = '"Questrial", system-ui, sans-serif';
const MONO = '"Geist Mono", ui-monospace, monospace';
const CJK = '"Microsoft YaHei", "PingFang SC", "Noto Sans SC", system-ui, sans-serif';
const HEART = new Path2D('M12 20.5s-7.2-4.4-9.4-8.6C1 8.8 2.7 4.8 6.4 4.8c2.2 0 3.7 1.3 4.6 2.7.9-1.4 2.4-2.7 4.6-2.7 3.7 0 5.4 4 3.8 7.1-2.2 4.2-9.4 8.6-9.4 8.6z');

const bitmaps = new Map();
const alphas = new Map();
let fontsReady = null;

export function ensureFonts() {
  fontsReady ??= Promise.all([document.fonts.load(`24px ${SANS}`), document.fonts.load(`500 40px ${MONO}`)]).catch(() => null);
  return fontsReady;
}

export function loadBitmap(url) {
  if (!url) return Promise.resolve(null);
  if (!bitmaps.has(url)) {
    const job = fetch(url)
      .then((r) => {
        if (!r.ok) throw new Error(`Bild nicht gefunden (${r.status}).`);
        return r.blob();
      })
      .then((blob) => createImageBitmap(blob));
    job.catch(() => bitmaps.delete(url));
    bitmaps.set(url, job);
  }
  return bitmaps.get(url);
}

// Sichtbarer Bereich eines Freistellers und wie viel der untersten Zeile deckt
// (Halbkörper reichen dann bis zum Bildrand).
function alphaInfo(url, bitmap) {
  if (alphas.has(url)) return alphas.get(url);
  const scale = Math.min(1, 480 / Math.max(bitmap.width, bitmap.height));
  const w = Math.max(1, Math.round(bitmap.width * scale));
  const h = Math.max(1, Math.round(bitmap.height * scale));
  const ctx = new OffscreenCanvas(w, h).getContext('2d', { willReadFrequently: true });
  ctx.drawImage(bitmap, 0, 0, w, h);
  const { data } = ctx.getImageData(0, 0, w, h);
  let x0 = w;
  let y0 = h;
  let x1 = -1;
  let y1 = -1;
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      if (data[(y * w + x) * 4 + 3] > 24) {
        if (x < x0) x0 = x;
        if (x > x1) x1 = x;
        if (y < y0) y0 = y;
        if (y > y1) y1 = y;
      }
    }
  }
  if (x1 < 0) {
    x0 = 0; y0 = 0; x1 = w - 1; y1 = h - 1;
  }
  let solid = 0;
  for (let x = x0; x <= x1; x++) if (data[(y1 * w + x) * 4 + 3] > 128) solid++;
  const info = {
    bbox: { x: x0 / scale, y: y0 / scale, w: (x1 - x0 + 1) / scale, h: (y1 - y0 + 1) / scale },
    bottomCoverage: solid / (x1 - x0 + 1),
  };
  alphas.set(url, info);
  return info;
}

function drawCover(ctx, { color, angle, promi }) {
  ctx.fillStyle = color;
  ctx.fillRect(0, 0, W, H);
  const box = coverBox(angle ?? 0);
  ctx.save();
  ctx.translate(box.cx, box.cy);
  ctx.rotate((box.angle * Math.PI) / 180);
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(-box.w / 2, -box.h / 2, box.w, box.h);
  ctx.restore();
  if (!promi) return;
  const { bbox, bottomCoverage } = promi.info;
  const p = promiPlacement({ box, width: bbox.w, height: bbox.h, halfBody: isHalfBody(bottomCoverage) });
  ctx.drawImage(promi.bitmap, bbox.x, bbox.y, bbox.w, bbox.h, p.x, p.y, p.w, p.h);
}

// Zeilenumbruch für den Titel, höchstens maxLines Zeilen, sonst mit „…“.
function wrap(ctx, text, maxWidth, maxLines) {
  const words = String(text).split(/(\s+)/).filter((w) => w.trim());
  const lines = [];
  let line = '';
  const push = (s) => lines.push(s);
  for (const word of words) {
    const test = line ? `${line} ${word}` : word;
    if (ctx.measureText(test).width <= maxWidth) {
      line = test;
      continue;
    }
    if (line) push(line);
    line = '';
    // Wörter ohne Leerzeichen (etwa Chinesisch) Zeichen für Zeichen umbrechen.
    for (const ch of word) {
      if (ctx.measureText(line + ch).width > maxWidth && line) {
        push(line);
        line = '';
      }
      line += ch;
    }
  }
  if (line) push(line);
  if (lines.length <= maxLines) return lines;
  const kept = lines.slice(0, maxLines);
  let last = kept[maxLines - 1];
  while (last && ctx.measureText(`${last}…`).width > maxWidth) last = last.slice(0, -1);
  kept[maxLines - 1] = `${last.trimEnd()}…`;
  return kept;
}

function drawCard(ctx, { card, shop, product, placeholder }) {
  const { w, h, photo } = cardSize();
  const style = SHOP_STYLE[shop] ?? SHOP_STYLE.taobao;
  const pad = CARD.pad;
  ctx.save();
  ctx.translate(card.x * W + w / 2, card.y * H + h / 2);
  ctx.rotate(((card.angle ?? 0) * Math.PI) / 180);
  ctx.translate(-w / 2, -h / 2);

  ctx.save();
  ctx.shadowColor = 'rgba(10, 10, 10, 0.28)';
  ctx.shadowBlur = 38;
  ctx.shadowOffsetY = 14;
  ctx.fillStyle = '#ffffff';
  ctx.beginPath();
  ctx.roundRect(0, 0, w, h, 18);
  ctx.fill();
  ctx.restore();

  ctx.textBaseline = 'middle';
  ctx.font = `24px ${CJK}`;
  const badgeW = Math.ceil(ctx.measureText(style.badge).width) + 22;
  ctx.fillStyle = style.color;
  ctx.beginPath();
  ctx.roundRect(pad, (CARD.header - 36) / 2, badgeW, 36, 8);
  ctx.fill();
  ctx.fillStyle = '#ffffff';
  ctx.fillText(style.badge, pad + 11, CARD.header / 2 + 1);
  ctx.fillStyle = '#1b1b1b';
  ctx.font = `22px ${SANS}`;
  ctx.fillText(style.name, pad + badgeW + 12, CARD.header / 2 + 1);

  const top = CARD.header;
  ctx.save();
  ctx.beginPath();
  ctx.roundRect(pad, top, photo, photo, 10);
  ctx.clip();
  ctx.fillStyle = '#efefef';
  ctx.fillRect(pad, top, photo, photo);
  if (product) {
    const s = Math.max(photo / product.width, photo / product.height);
    const sw = photo / s;
    const sh = photo / s;
    ctx.drawImage(product, (product.width - sw) / 2, (product.height - sh) / 2, sw, sh, pad, top, photo, photo);
  } else if (placeholder) {
    ctx.fillStyle = '#8c8c8c';
    ctx.font = `24px ${SANS}`;
    ctx.textAlign = 'center';
    ctx.fillText('Produktfoto einfügen', pad + photo / 2, top + photo / 2);
    ctx.textAlign = 'start';
  }
  ctx.restore();

  const info = top + photo + 20;
  ctx.textBaseline = 'top';
  const price = formatPrice(card.price);
  if (price) {
    ctx.fillStyle = style.color;
    ctx.font = `500 38px ${MONO}`;
    ctx.fillText(price, pad, info);
  }
  ctx.save();
  ctx.translate(w - pad - 32, info + 2);
  ctx.scale(32 / 24, 32 / 24);
  ctx.lineWidth = 1.7;
  ctx.strokeStyle = '#a3a3a3';
  ctx.stroke(HEART);
  ctx.restore();
  if (card.title) {
    ctx.fillStyle = '#1b1b1b';
    ctx.font = `24px ${SANS}`;
    wrap(ctx, card.title, photo, 2).forEach((line, i) => ctx.fillText(line, pad, info + 52 + i * 30));
  }
  ctx.restore();
}

function drawFind(ctx, { bg, focus, link, card, product, placeholder }) {
  ctx.fillStyle = '#e8e8e8';
  ctx.fillRect(0, 0, W, H);
  if (bg) {
    const f = coverFit({ imgW: bg.width, imgH: bg.height, focus: focus ?? { x: 0.5, y: 0.5 } });
    ctx.drawImage(bg, f.sx, f.sy, f.sw, f.sh, 0, 0, W, H);
  }
  if (link && card) drawCard(ctx, { card, shop: link.shop, product, placeholder });
}

const safe = (p) => p.catch(() => null);

// spec: { kind: 'cover', color, angle, promiUrl } oder
//       { kind: 'find', image, focus, link, card }.
// isCurrent() verhindert, dass ein veralteter Auftrag eine neuere Vorschau übermalt.
export async function paint(canvas, scale, spec, { placeholder = true, isCurrent = () => true } = {}) {
  await ensureFonts();
  if (spec.kind === 'cover') {
    const bitmap = await safe(loadBitmap(spec.promiUrl));
    if (!isCurrent()) return false;
    const ctx = canvas.getContext('2d');
    ctx.setTransform(scale, 0, 0, scale, 0, 0);
    drawCover(ctx, { color: spec.color, angle: spec.angle, promi: bitmap ? { bitmap, info: alphaInfo(spec.promiUrl, bitmap) } : null });
    return true;
  }
  const [bg, product] = await Promise.all([safe(loadBitmap(spec.image)), safe(loadBitmap(spec.card?.photo))]);
  if (!isCurrent()) return false;
  const ctx = canvas.getContext('2d');
  ctx.setTransform(scale, 0, 0, scale, 0, 0);
  drawFind(ctx, { bg, focus: spec.focus, link: spec.link, card: spec.card, product, placeholder });
  return true;
}

// Ganze Folie als PNG (für den Export).
export async function renderPng(spec) {
  const canvas = new OffscreenCanvas(W, H);
  await paint(canvas, 1, spec, { placeholder: false });
  const blob = await canvas.convertToBlob({ type: 'image/png' });
  return new Uint8Array(await blob.arrayBuffer());
}

// Ganze Folie als Blob-URL (für die große Ansicht).
export async function renderUrl(spec) {
  const canvas = new OffscreenCanvas(W, H);
  await paint(canvas, 1, spec);
  return URL.createObjectURL(await canvas.convertToBlob({ type: 'image/png' }));
}

// Maße eines Hintergrunds, gebraucht fürs Verschieben des Ausschnitts.
export async function imageSize(url) {
  const bitmap = await safe(loadBitmap(url));
  return bitmap ? { imgW: bitmap.width, imgH: bitmap.height } : null;
}
