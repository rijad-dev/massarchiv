// Foto-Klicks aus der Leinwand. Die Nachricht kommt von unserer Brücke, aber
// aus einer Seite voller fremdem Inhalt: Nummer und Rechteck werden streng
// geprüft, Adressen kommen nur aus der Foto-Liste der Seite (vom eigenen
// Server erzeugt) und werden hier noch einmal gefiltert.

import { isYupooPhotoUrl } from '../../../shared/yupoo.js';

const MAX_PHOTOS = 80;
const MAX_SIDE = 20_000;
const isNum = (v) => typeof v === 'number' && Number.isFinite(v);

export function canvasPhotos(meta) {
  const list = Array.isArray(meta?.photos) ? meta.photos : [];
  return list.filter((u) => typeof u === 'string' && isYupooPhotoUrl(u)).slice(0, MAX_PHOTOS);
}

// Klick auf ein Albumfoto → { index, rect } in Bildschirm-Koordinaten der
// App, oder null. Das Rechteck wird ins sichtbare Fenster gelegt: Dort
// beginnt die Animation.
export function readPhotoClick(data, photos, frame) {
  if (!data || data.type !== 'photo') return null;
  const { index, rect } = data;
  if (!Number.isInteger(index) || index < 0 || index >= photos.length) return null;
  if (!rect || ![rect.x, rect.y, rect.w, rect.h].every(isNum)) return null;
  if (rect.w <= 0 || rect.h <= 0 || rect.w > MAX_SIDE || rect.h > MAX_SIDE) return null;
  const w = Math.min(rect.w, frame.w);
  const h = Math.min(rect.h, frame.h);
  const x = Math.min(Math.max(rect.x, 0), frame.w - w);
  const y = Math.min(Math.max(rect.y, 0), frame.h - h);
  return { index, rect: { x: frame.x + x, y: frame.y + y, w, h } };
}
