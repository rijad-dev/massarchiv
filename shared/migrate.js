// Migration der gespeicherten Daten von v1 nach v2. Rein und idempotent:
// Ein bereits migriertes Teil kommt unverändert zurück.
//
// Nichts geht verloren: Nicht zuordenbare Größen wandern nach sizeText und
// werden markiert, alte Analyse-Ergebnisse bleiben als legacyResult erhalten,
// Regionen-Rückmeldungen aus Notizen sind als unbestätigt gekennzeichnet.

import { CATEGORIES, isTemplateChart } from './categories.js';
import { normalizeChart } from './fit/chart.js';
import { matchOwnedSize } from './fit/parse.js';
import { isModeled, deriveOverallFit } from './fit/feedback.js';
import { suggestFeedback } from './fit/notes.js';
import { findDuplicates } from './fit/duplicates.js';
import { predictFit, elasticHint } from './fit/predict.js';
import { ENGINE_VERSION } from './fit/config.js';

export const SCHEMA_VERSION = 2;

const nowIso = () => new Date().toISOString();

// Kurzfassung eines Urteils zum Speichern auf der Wunschliste. Das volle Urteil lässt
// sich jederzeit neu berechnen.
export function compactCheck(verdict, at = nowIso()) {
  const rec = verdict.sizes?.find((s) => s.size === verdict.recommended);
  return {
    engineVersion: verdict.engineVersion ?? ENGINE_VERSION,
    at,
    hasBasis: Boolean(verdict.hasBasis),
    reason: verdict.reason ?? null,
    recommended: verdict.recommended ?? null,
    alternative: verdict.alternative ?? null,
    verdict: rec?.verdict ?? null,
    confidence: verdict.confidence ?? 'niedrig',
    confidenceReason: verdict.confidenceReason ?? null,
  };
}

function cleanChart(chart, category) {
  if (!chart || isTemplateChart(chart)) return null;
  return normalizeChart(chart, { category });
}

export function migrateGarment(g, { labels, now = nowIso() } = {}) {
  if (!g || g.schemaVersion >= SCHEMA_VERSION) return g;
  const category = CATEGORIES.includes(g.category) ? g.category : 'Sonstiges';
  const modeled = isModeled(category);
  const chart = modeled ? cleanChart(g.chart, category) : null;
  const flags = { ...(g.flags ?? {}) };

  const rawSize = String(g.ownedSize ?? '').trim();
  let ownedSize = null;
  let sizeText = typeof g.sizeText === 'string' ? g.sizeText : '';
  if (chart) {
    ownedSize = matchOwnedSize(rawSize, chart.sizes);
    if (!ownedSize && rawSize) {
      sizeText = rawSize;
      flags.sizeUnmatched = true;
    }
  } else if (rawSize) {
    sizeText = rawSize;
  }

  let feedback = null;
  if (modeled) {
    const fromLabels = labels?.[g.id];
    feedback = fromLabels && typeof fromLabels === 'object' ? { ...fromLabels } : suggestFeedback({ ...g, category });
  }
  if (['Shorts', 'Hose / Jeans'].includes(category) && elasticHint(g) && flags.elasticWaist === undefined) {
    flags.elasticSuggested = true;
  }

  return {
    ...g,
    schemaVersion: SCHEMA_VERSION,
    category,
    chart,
    ownedSize,
    sizeText,
    feedback,
    feedbackConfirmed: false,
    fit: feedback ? deriveOverallFit(feedback, category) : (g.fit ?? 'Ungetragen / unsicher'),
    colors: Array.isArray(g.colors) ? g.colors : [],
    links: Array.isArray(g.links) ? g.links : [],
    images: Array.isArray(g.images) ? g.images : [],
    flags,
    createdAt: g.createdAt ?? now,
    updatedAt: now,
  };
}

export function migrateHistoryEntry(h, { wardrobe = [], now = nowIso() } = {}) {
  if (!h || h.schemaVersion >= SCHEMA_VERSION) return h;
  const category = CATEGORIES.includes(h.category) ? h.category : 'Sonstiges';
  const chart = cleanChart(h.chart, category) ?? normalizeChart(h.chart, { category });
  const { result, ...rest } = h;
  const product = { category, chart, brand: h.brand, name: h.name, material: h.material, productNote: h.productNote };
  return {
    ...rest,
    schemaVersion: SCHEMA_VERSION,
    category,
    chart,
    colors: Array.isArray(h.colors) ? h.colors : [],
    links: Array.isArray(h.links) ? h.links : [],
    images: Array.isArray(h.images) ? h.images : [],
    legacyResult: result ?? h.legacyResult ?? null,
    check: compactCheck(predictFit({ wardrobe, product }), now),
  };
}

// Migriert alles in der richtigen Reihenfolge: erst die Garderobe (mit
// Duplikat-Markierung), dann der Verlauf gegen die migrierte Garderobe.
export function migrateAll({ wardrobe = [], history = [], trash = [] } = {}, { labels, now = nowIso() } = {}) {
  const dups = findDuplicates(wardrobe);
  const migrated = wardrobe.map((g) => {
    const m = migrateGarment(g, { labels, now });
    if (dups.has(g.id)) return { ...m, flags: { ...m.flags, duplicateOf: dups.get(g.id) } };
    return m;
  });
  return {
    wardrobe: migrated,
    trash: trash.map((t) => ({ ...migrateGarment(t, { labels, now }), deletedAt: t.deletedAt })),
    history: history.map((h) => migrateHistoryEntry(h, { wardrobe: migrated, now })),
  };
}
