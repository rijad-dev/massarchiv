// Teilen: was von einem Seller oder Teil in die geteilte Seite darf, und die
// Auswahl dafür. Private Notizen, Favoriten und Zeitpunkte bleiben draußen;
// geteilt wird nur der eigene Info-Text (shareNote).

import { affiliateUrl } from './affiliate.js';

export const MAX_SHARE_NOTE = 500;

const text = (v) => String(v ?? '').trim();

export function sellerItem(seller, { info = '', tags = true } = {}) {
  return { name: seller.name, url: seller.url, meta: tags ? (seller.tags ?? []).join(' · ') : '', info: text(info) };
}

// Produkte gehen nur mit eigenem Affiliate-Link hinaus, sonst null.
export function productItem(entry, { code, info = '', price = '', image = null } = {}) {
  const url = affiliateUrl(entry.links, code);
  if (!url) return null;
  const name = entry.name || entry.brand || 'Ohne Namen';
  return { name, url, meta: [entry.name ? entry.brand : '', price].filter(Boolean).join(' · '), info: text(info), image };
}

export function setMany(selected, ids, on) {
  const next = new Set(selected);
  for (const id of ids) {
    if (on) next.add(id);
    else next.delete(id);
  }
  return next;
}

export function selectionState(selected, ids) {
  const n = ids.filter((id) => selected.has(id)).length;
  if (!n) return 'keine';
  return n === ids.length ? 'alle' : 'manche';
}

const UMLAUTS = { ä: 'ae', ö: 'oe', ü: 'ue', ß: 'ss' };

export function shareFileName(title) {
  const slug = String(title ?? '').toLowerCase().replace(/[äöüß]/g, (c) => UMLAUTS[c]).replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 60);
  return `${slug || 'massarchiv'}.html`;
}
