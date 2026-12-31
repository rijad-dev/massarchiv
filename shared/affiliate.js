// Affiliate-Links für KakoBuy: Die Artikelseite nimmt den Shop-Link als url
// und den Code als affcode. Den Shop-Link baut Maßarchiv aus Shop und Nummer
// neu, ein fremder Code aus einem eingefügten Agenten-Link fällt dabei weg.

import { bestShopLink } from './shops.js';

export const AFF_CODE = /^[A-Za-z0-9_-]{2,40}$/;
const KAKOBUY = /(^|\.)kakobuy\.com$/i;

// Code selbst oder ein KakoBuy-Link, der ihn trägt; sonst null. Kurzlinks
// (ikako.vip) nennen den Code nicht sicher und werden deshalb nicht erraten.
export function readAffCode(input) {
  const s = String(input ?? '').trim();
  if (AFF_CODE.test(s)) return s;
  try {
    const u = new URL(/^https?:\/\//i.test(s) ? s : `https://${s}`);
    if (!KAKOBUY.test(u.hostname)) return null;
    const query = `${u.search}&${u.hash.split('?')[1] ?? ''}`;
    const code = query.match(/[?&]affcode=([^&#]*)/i)?.[1] ?? '';
    return AFF_CODE.test(code) ? code : null;
  } catch {
    return null;
  }
}

// Ohne gültigen Code oder Shop-Link null, nie ein Link ohne Code.
export function affiliateUrl(links, code) {
  const shop = bestShopLink(links);
  if (!shop || !AFF_CODE.test(String(code ?? ''))) return null;
  return `https://www.kakobuy.com/item/details?url=${encodeURIComponent(shop.url)}&affcode=${code}`;
}
