// doppel.fit zeigt QC-Fotos aus den Lagern der Agenten zu einem Shop-Artikel.
// Den Link baut Maßarchiv selbst aus dem Shop-Link, so wie doppel.fit seine
// eigenen Links baut: https://doppel.fit/item/<taobao|weidian|1688>/<Nummer>.
// Tmall-Artikel sind Taobao-Artikel. Abgerufen wird dabei nichts.
//
// Eingebettet trägt der Frame den Bezug im Namen (massarchiv-doppel:<ref>),
// damit die Erweiterung die abgelesene Bildanzahl zuordnen kann.

import { bestShopLink } from './shops.js';

export const DOPPEL_ORIGIN = 'https://doppel.fit';
export const FRAME_PREFIX = 'massarchiv-doppel:';
export const MAX_QC_COUNT = 1_000_000;

const PLATFORM = { taobao: 'taobao', tmall: 'taobao', weidian: 'weidian', 1688: '1688' };

export function doppelUrlOf(shop) {
  const platform = shop ? PLATFORM[shop.shop] : null;
  return platform && /^\d{5,20}$/.test(String(shop.id)) ? `${DOPPEL_ORIGIN}/item/${platform}/${shop.id}` : null;
}

// Aus allen Links eines Teils, Weidian zuerst (wie beim Preis).
export function doppelUrl(links) {
  return doppelUrlOf(bestShopLink(links));
}

export const frameName = (ref) => `${FRAME_PREFIX}${ref}`;

export function refOfFrame(name) {
  const s = String(name ?? '');
  return s.startsWith(FRAME_PREFIX) ? s.slice(FRAME_PREFIX.length) : null;
}

// Meldung der Erweiterung aus einem normalen Browser-Tab, der über den Link
// von Maßarchiv kam: { platform, id, count } → Link und Anzahl, sonst null.
export function readDoppelReport(body) {
  if (!body || typeof body !== 'object') return null;
  const { platform, id, count } = body;
  if (!['taobao', 'weidian', '1688'].includes(platform)) return null;
  if (typeof id !== 'string' || !/^\d{5,20}$/.test(id)) return null;
  if (!Number.isInteger(count) || count < 0 || count > MAX_QC_COUNT) return null;
  return { url: `${DOPPEL_ORIGIN}/item/${platform}/${id}`, count };
}

// Nachricht der Erweiterung aus dem Frame: { source, ref, count }.
export function readDoppelMessage(data) {
  if (!data || typeof data !== 'object' || data.source !== 'massarchiv-doppel') return null;
  const { ref, count } = data;
  if (typeof ref !== 'string' || !ref || ref.length > 160) return null;
  if (!Number.isInteger(count) || count < 0 || count > MAX_QC_COUNT) return null;
  return { ref, count };
}
