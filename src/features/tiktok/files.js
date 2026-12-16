// Bilder für die TikTok-Seite vorbereiten und den fertigen Post als ZIP
// ausgeben. PNG und WebP mit echten durchsichtigen Stellen (iPhone „Motiv
// kopieren“) bleiben PNG; alles andere wird JPEG und auf dem Server
// freigestellt.

import { zipStore } from '../../lib/zip.js';
import { renderPng } from './render.js';
import { slideFileNames, zipName, describePost, isTransparent } from './logic.js';

export const HEIC_HINT = 'iPhone-Fotos im HEIC-Format kann der Browser nicht zeichnen. Bitte als JPEG schicken (iPhone: Einstellungen › Fotos › Auf Mac oder PC übertragen: Automatisch).';
const MAX_EDGE = { jpeg: 2400, png: 2000 };
const KEEP_AS_IS = 6 * 1024 * 1024;

export const isHeic = (file) => /image\/hei[cf]/i.test(file?.type ?? '') || /\.(heic|heif)$/i.test(file?.name ?? '');
export const isImageFile = (file) => /^image\//.test(file?.type ?? '') || isHeic(file);

export function newSlideId() {
  const bytes = crypto.getRandomValues(new Uint8Array(8));
  return [...bytes].map((b) => b.toString(16).padStart(2, '0')).join('');
}

export const newSlide = (over = {}) => ({ id: newSlideId(), image: null, focus: { x: 0.5, y: 0.5 }, link: null, card: null, ...over });

function asDataUrl(blob) {
  return new Promise((resolve, reject) => {
    const r = new FileReader();
    r.onload = () => resolve(r.result);
    r.onerror = () => reject(new Error('Datei konnte nicht gelesen werden.'));
    r.readAsDataURL(blob);
  });
}

function hasRealAlpha(bitmap) {
  const s = Math.min(1, 256 / Math.max(bitmap.width, bitmap.height));
  const canvas = new OffscreenCanvas(Math.max(1, Math.round(bitmap.width * s)), Math.max(1, Math.round(bitmap.height * s)));
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  ctx.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
  return isTransparent(ctx.getImageData(0, 0, canvas.width, canvas.height).data);
}

// Datei → Base64-Daten-URL in vernünftiger Größe.
export async function readForUpload(file) {
  if (isHeic(file)) throw new Error(HEIC_HINT);
  if (!/^image\/(jpeg|png|webp)$/.test(file.type)) throw new Error('Nur JPEG, PNG oder WebP.');
  const bitmap = await createImageBitmap(file);
  try {
    const png = file.type !== 'image/jpeg' && hasRealAlpha(bitmap);
    const scale = Math.min(1, (png ? MAX_EDGE.png : MAX_EDGE.jpeg) / Math.max(bitmap.width, bitmap.height));
    if (scale === 1 && file.size <= KEEP_AS_IS && (png || file.type === 'image/jpeg')) return asDataUrl(file);
    const canvas = new OffscreenCanvas(Math.round(bitmap.width * scale), Math.round(bitmap.height * scale));
    canvas.getContext('2d').drawImage(bitmap, 0, 0, canvas.width, canvas.height);
    return asDataUrl(await canvas.convertToBlob(png ? { type: 'image/png' } : { type: 'image/jpeg', quality: 0.92 }));
  } finally {
    bitmap.close();
  }
}

// Alle Folien in voller Größe (Cover zuerst).
export async function renderFiles({ cover, promi, slides }) {
  const names = slideFileNames(slides.length + 1);
  const files = [{ name: names[0], data: await renderPng({ kind: 'cover', color: cover.color.hex, angle: cover.angle, promiUrl: promi?.cutout ?? null }) }];
  for (let i = 0; i < slides.length; i++) {
    const s = slides[i];
    files.push({ name: names[i + 1], data: await renderPng({ kind: 'find', image: s.image, focus: s.focus, link: s.link, card: s.card }) });
  }
  return files;
}

export function packZip({ number, date, files, slides, promi }) {
  const credit = promi?.source === 'wikimedia' ? promi.credit : null;
  const text = describePost({ number, date, slides, credit });
  const zip = zipStore([...files, { name: 'beschreibung.txt', data: new TextEncoder().encode(text) }], date);
  return { blob: new Blob([zip], { type: 'application/zip' }), name: zipName(number, date) };
}

export function download({ blob, name }) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = name;
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 15_000);
}
