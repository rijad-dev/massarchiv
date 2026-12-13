// Haul: Teile von der Wunschliste, die zusammen bestellt werden. Gewicht pro
// Teil (eingetragen oder nach Kategorie geschätzt), Verpackung als Pauschale,
// Preis in ¥ (von Hand vor Weidian vor Albumtitel) und Umrechnung in €.
// Rein rechnend, ohne Abrufe.

import { priceFromTitle } from './yupoo.js';

// Schätzgewichte in Gramm. Hoodie, T-Shirt und Jeans laut Vorgabe, der Rest
// nach typischen Werten; pro Teil überschreibbar.
export const WEIGHT_ESTIMATES = {
  'T-Shirt': 280,
  'Longsleeve': 380,
  'Hoodie / Pullover': 850,
  'Jacke': 1100,
  'Hose / Jeans': 750,
  'Shorts': 350,
  'Schuhe': 1400,
  'Accessoires': 200,
  'Sonstiges': 400,
};
export const DEFAULT_PACKAGING_G = 400;
export const MAX_WEIGHT_G = 20_000;

const validGrams = (g) => Number.isInteger(g) && g > 0 && g <= MAX_WEIGHT_G;
const round2 = (n) => Math.round(n * 100) / 100;

export const inHaul = (entry) => Boolean(entry?.haul);

export function itemWeight(entry) {
  if (validGrams(entry?.weightG)) return { grams: entry.weightG, estimated: false };
  return { grams: WEIGHT_ESTIMATES[entry?.category] ?? WEIGHT_ESTIMATES.Sonstiges, estimated: true };
}

// Preis in ¥ mit Quelle, oder null.
export function priceOf(entry) {
  const p = entry?.price;
  if (p && Number.isFinite(p.cny) && p.cny > 0 && (p.source === 'hand' || p.source === 'weidian')) return { ...p, cny: round2(p.cny) };
  const fromTitle = priceFromTitle(entry?.source?.title ?? '');
  return fromTitle ? { cny: round2(fromTitle.amount), source: 'yupoo' } : null;
}

export function cnyToEur(cny, cnyPerEur) {
  if (!Number.isFinite(cny) || !Number.isFinite(cnyPerEur) || cnyPerEur <= 0) return null;
  return round2(cny / cnyPerEur);
}

export function haulTotals(entries, { packagingG = DEFAULT_PACKAGING_G } = {}) {
  const items = (entries ?? []).filter(inHaul);
  const pack = Number.isInteger(packagingG) && packagingG >= 0 ? packagingG : DEFAULT_PACKAGING_G;
  let goodsG = 0;
  let estimated = 0;
  let cny = 0;
  let priced = 0;
  for (const e of items) {
    const w = itemWeight(e);
    goodsG += w.grams;
    if (w.estimated) estimated += 1;
    const p = priceOf(e);
    if (p) {
      cny += p.cny;
      priced += 1;
    }
  }
  return { count: items.length, goodsG, packagingG: pack, totalG: goodsG + pack, estimated, cny: round2(cny), priced, unpriced: items.length - priced };
}

export function formatWeight(grams) {
  if (!Number.isFinite(grams)) return '';
  if (grams < 1000) return `${Math.round(grams)} g`;
  return `${String(Math.round(grams / 10) / 100).replace('.', ',')} kg`;
}
