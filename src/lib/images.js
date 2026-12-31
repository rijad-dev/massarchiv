// Bilder im Browser vorbereiten: verkleinern, als Base64 für KI und Upload,
// Hauptfarben lokal aus dem Produktfoto lesen (keine KI nötig).

import { api } from './api.js';

const MAX_EDGE = 2200;

function loadImage(src) {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error('Bild konnte nicht gelesen werden.'));
    img.src = src;
  });
}

function readAsDataUrl(file) {
  return new Promise((resolve, reject) => {
    const r = new FileReader();
    r.onload = () => resolve(r.result);
    r.onerror = () => reject(new Error('Datei konnte nicht gelesen werden.'));
    r.readAsDataURL(file);
  });
}

// Datei → { id, dataUrl, mimeType, base64 } in vernünftiger Größe.
export async function prepareImage(file) {
  if (!/^image\/(jpeg|png|webp)$/.test(file.type)) throw new Error('Nur JPEG, PNG oder WebP.');
  const original = await readAsDataUrl(file);
  const img = await loadImage(original);
  const scale = Math.min(1, MAX_EDGE / Math.max(img.width, img.height));
  let dataUrl = original;
  let mimeType = file.type;
  if (scale < 1 || file.size > 4 * 1024 * 1024) {
    const canvas = document.createElement('canvas');
    canvas.width = Math.round(img.width * scale);
    canvas.height = Math.round(img.height * scale);
    canvas.getContext('2d').drawImage(img, 0, 0, canvas.width, canvas.height);
    mimeType = 'image/jpeg';
    dataUrl = canvas.toDataURL(mimeType, 0.9);
  }
  return {
    id: Math.random().toString(36).slice(2, 10),
    dataUrl,
    mimeType,
    base64: dataUrl.split(',')[1],
  };
}

export async function uploadImage(prepared) {
  const { url } = await api.post('/api/images', { data: prepared.base64, mimeType: prepared.mimeType }, { timeout: 60_000 });
  return url;
}

const hex = (n) => n.toString(16).padStart(2, '0');

// Bis zu drei Hauptfarben, Hintergrund (Farbe der Bildränder) ausgeklammert.
export async function dominantColors(dataUrl, max = 3) {
  const img = await loadImage(dataUrl);
  const size = 48;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  ctx.drawImage(img, 0, 0, size, size);
  const { data } = ctx.getImageData(0, 0, size, size);
  const at = (x, y) => {
    const i = (y * size + x) * 4;
    return [data[i], data[i + 1], data[i + 2]];
  };
  const corners = [at(0, 0), at(size - 1, 0), at(0, size - 1), at(size - 1, size - 1)];
  const near = (a, b) => Math.abs(a[0] - b[0]) + Math.abs(a[1] - b[1]) + Math.abs(a[2] - b[2]) < 60;
  const buckets = new Map();
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const px = at(x, y);
      if (corners.some((c) => near(c, px))) continue;
      const key = px.map((v) => v >> 5).join(',');
      const b = buckets.get(key) ?? { n: 0, r: 0, g: 0, bl: 0 };
      b.n++;
      b.r += px[0];
      b.g += px[1];
      b.bl += px[2];
      buckets.set(key, b);
    }
  }
  return [...buckets.values()]
    .sort((a, b) => b.n - a.n)
    .filter((b) => b.n > 12)
    .slice(0, max)
    .map((b) => `#${hex(Math.round(b.r / b.n))}${hex(Math.round(b.g / b.n))}${hex(Math.round(b.bl / b.n))}`);
}

// Kleines Vorschaubild auf Weiß als Data-URL, zum Einbetten in geteilte Seiten.
export async function thumbDataUrl(src, max = 560) {
  if (!src) return null;
  const img = await loadImage(src);
  const scale = Math.min(1, max / Math.max(img.width, img.height));
  const canvas = document.createElement('canvas');
  canvas.width = Math.max(1, Math.round(img.width * scale));
  canvas.height = Math.max(1, Math.round(img.height * scale));
  const ctx = canvas.getContext('2d');
  ctx.fillStyle = '#fff';
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
  return canvas.toDataURL('image/jpeg', 0.8);
}
