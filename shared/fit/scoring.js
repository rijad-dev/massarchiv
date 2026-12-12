// Gemeinsame Bausteine für Urteile aus Kleidungs- und Körpermaß-Tabellen.

import { UTILITY } from './config.js';
import { scaleFor, deriveOverallFit } from './feedback.js';

export const ALTERNATIVE_GAP = 0.1;

const normBrand = (s) => String(s ?? '').trim().toLowerCase();

export function noBasis(base, reason) {
  return {
    ...base,
    hasBasis: false,
    reason,
    recommended: null,
    alternative: null,
    confidence: 'niedrig',
    confidenceReason: reason,
    tip: null,
  };
}

export function utilityOf(region, probs, lengthPref) {
  const lengthScale = scaleFor(region) === 'laenge' && region !== 'fusslaenge';
  const table = lengthScale ? (UTILITY.laenge[lengthPref] ?? UTILITY.laenge.egal) : UTILITY.umfang;
  return probs.reduce((acc, p, i) => acc + p * table[i], 0);
}

export function sizeVerdict(decisive) {
  if (decisive.every((a) => a.probs[2] >= 0.5)) return 'passt';
  if (decisive.some((a) => a.probs[0] + a.probs[4] >= 0.5 || a.probs[0] + a.probs[1] >= 0.7)) return 'passt-nicht';
  return 'knapp';
}

export function rankSizes(sizes) {
  const ranked = sizes.filter((s) => s.verdict).sort((a, b) => b.utility - a.utility);
  const recommended = ranked[0]?.size ?? null;
  const alternative = ranked[1] && ranked[0].utility - ranked[1].utility < ALTERNATIVE_GAP ? ranked[1].size : null;
  return { ranked, recommended, alternative };
}

export function brandMemory(wardrobe, product) {
  const brand = normBrand(product?.brand);
  if (!brand) return [];
  return (Array.isArray(wardrobe) ? wardrobe : [])
    .filter((g) => g && normBrand(g.brand) === brand && g.category === product.category)
    .map((g) => ({
      garmentId: g.id,
      label: [g.brand, g.name].filter(Boolean).join(' '),
      ownedSize: g.ownedSize ?? '',
      fit: g.feedback ? deriveOverallFit(g.feedback, g.category) : (g.fit ?? 'Ungetragen / unsicher'),
    }));
}
