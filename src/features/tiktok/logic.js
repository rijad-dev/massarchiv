// Reine Hilfen der TikTok-Seite: Preis, Dateinamen, Beschreibung, Ziel beim
// Einfügen, Treffer auf der gedrehten Karte und das Übernehmen einer
// Link-Antwort. Ohne DOM, damit sie sich testen lassen.

import { cardSize, W, H } from '../../../shared/tiktok/layout.js';

// Zeichen und Farbe je Shop für die Kopfzeile der Karte.
export const SHOP_STYLE = {
  taobao: { badge: '淘宝', name: 'Taobao', color: '#ff5000' },
  tmall: { badge: '天猫', name: 'Tmall', color: '#ff0036' },
  weidian: { badge: '微店', name: 'Weidian', color: '#e4393c' },
  1688: { badge: '1688', name: '1688', color: '#ff6a00' },
};

export function formatPrice(price) {
  if (typeof price !== 'number' || !Number.isFinite(price)) return '';
  return `¥${Number.isInteger(price) ? price : price.toFixed(2)}`;
}

const pad = (n) => String(n).padStart(2, '0');
const dayDe = (d) => `${pad(d.getDate())}.${pad(d.getMonth() + 1)}.${d.getFullYear()}`;
const dayIso = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;

export const slideFileNames = (count) => Array.from({ length: count }, (_, i) => (i === 0 ? '01-cover.png' : `${pad(i + 1)}.png`));
export const zipName = (number, date) => `tiktok-post-${number}-${dayIso(date)}.zip`;

// Text für die TikTok-Beschreibung: Funde mit Link, bei Wikimedia die Quelle.
export function describePost({ number, date, slides, credit }) {
  const lines = [`Post ${number} · ${dayDe(date)}`];
  (slides ?? []).forEach((s, i) => {
    if (!s?.link) return;
    const head = [`Fund ${i + 1}`, s.card?.title, formatPrice(s.card?.price)].filter(Boolean).join(' · ');
    lines.push('', head, s.link.input);
  });
  if (credit) {
    const source = [credit.artist, credit.license].filter(Boolean).join(', ');
    lines.push('', `Cover-Foto: ${source}, via Wikimedia Commons${credit.pageUrl ? ` (${credit.pageUrl})` : ''}`);
  }
  return `${lines.join('\n')}\n`;
}

// Wohin ein eingefügtes oder abgelegtes Bild geht: ans gewählte Ziel, sonst in
// den ersten Fund ohne Bild, dann in die erste Karte ohne Produktfoto, sonst in
// einen neuen Fund.
export function pasteTarget({ active, slides }) {
  if (active && slides.some((s) => s.id === active.slideId)) return active;
  const empty = slides.find((s) => !s.image);
  if (empty) return { slideId: empty.id, zone: 'bg' };
  const noPhoto = slides.find((s) => s.link && !s.card?.photo);
  if (noPhoto) return { slideId: noPhoto.id, zone: 'card' };
  return { slideId: null, zone: 'neu' };
}

// Liegt ein Punkt der Folie (in Bildpunkten 1080 × 1920) auf der gedrehten Karte?
export function cardHit(point, card) {
  if (!card) return false;
  const { w, h } = cardSize();
  const cx = card.x * W + w / 2;
  const cy = card.y * H + h / 2;
  const r = (-(card.angle ?? 0) * Math.PI) / 180;
  const dx = point.x - cx;
  const dy = point.y - cy;
  const x = dx * Math.cos(r) - dy * Math.sin(r);
  const y = dx * Math.sin(r) + dy * Math.cos(r);
  return Math.abs(x) <= w / 2 && Math.abs(y) <= h / 2;
}

// Antwort von /api/tiktok/link in einen Fund übernehmen. Eine schon gesetzte
// Karte behält Lage und Neigung.
export function withLinkResult(slide, result) {
  const placed = slide.card ? { x: slide.card.x, y: slide.card.y, angle: slide.card.angle } : {};
  return { ...slide, link: result.link, card: { ...result.card, ...placed } };
}

// Hat ein Bild wirklich durchsichtige Stellen (Freisteller)? Viele PNG haben
// einen Alphakanal, der überall deckt; die müssen noch freigestellt werden.
// data: RGBA-Pixel wie aus getImageData.
export function isTransparent(data, { below = 250, share = 0.005 } = {}) {
  const pixels = data.length / 4;
  if (!pixels) return false;
  let clear = 0;
  for (let i = 3; i < data.length; i += 4) if (data[i] < below) clear++;
  return clear / pixels >= share;
}

// Zustand eines Promi-Fotos für Pool und große Ansicht. „Benutzt“ geht vor
// allem anderen: Ein Foto, das auf einem fertigen Post war, kommt nie wieder.
export function photoStatus(promi, { coverPromiId = null, postNumbers = new Map() } = {}) {
  if (promi?.usedAt) {
    const n = postNumbers.get(promi.usedInPost);
    return n ? { kind: 'benutzt', label: `Benutzt in Post ${n}`, short: `Post ${n}` } : { kind: 'benutzt', label: 'Benutzt', short: 'Benutzt' };
  }
  if (promi?.state === 'freistellen') return { kind: 'freistellen', label: 'Wird freigestellt', short: 'Freistellen' };
  if (promi?.state === 'fehler') return { kind: 'fehler', label: 'Freistellen fehlgeschlagen', short: 'Fehler' };
  if (coverPromiId && promi?.id === coverPromiId) return { kind: 'cover', label: 'Auf dem Cover des Entwurfs', short: 'Cover' };
  return { kind: 'frei', label: 'Frei', short: 'Frei' };
}
