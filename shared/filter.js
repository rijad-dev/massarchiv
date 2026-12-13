// Filter-Kern für Garderobe und Wunschliste: Suche über alle Felder mit
// Umlaut-Faltung, Facetten-Zähler nach der Suche, Reset verschwundener Werte,
// stabile Sortierung mit fehlenden Daten am Ende.

import { deriveOverallFit, isModeled } from './fit/feedback.js';
import { chartIssues } from './fit/chart.js';

export function foldText(s) {
  return String(s ?? '').toLowerCase().normalize('NFKD').replace(/[̀-ͯ]/g, '').replace(/ß/g, 'ss');
}

// Für die Suche zusätzlich ae/oe/ue wie a/o/u: „groessen“ findet „Größen“.
// Beide Seiten werden gleich gefaltet, deshalb bleibt die Suche symmetrisch.
const searchFold = (s) => foldText(s).replace(/ae/g, 'a').replace(/oe/g, 'o').replace(/ue/g, 'u');

// Jedes Wort der Suche muss irgendwo vorkommen, egal in welchem Feld.
export function matchesQuery(query, fields) {
  const tokens = searchFold(query).split(/\s+/).filter(Boolean);
  if (!tokens.length) return true;
  const hay = searchFold(fields.flat().filter((v) => v !== null && v !== undefined).join(' '));
  return tokens.every((t) => hay.includes(t));
}

export function fitGroup(g) {
  const fit = g?.feedback ? deriveOverallFit(g.feedback, g.category) : g?.fit;
  if (fit === 'Perfekte Passform') return 'passt';
  if (fit === 'Etwas eng' || fit === 'Zu eng') return 'eng';
  if (fit === 'Etwas locker' || fit === 'Zu weit') return 'weit';
  return 'offen';
}

// Warum ein Teil Aufmerksamkeit braucht (leer = alles geklärt).
export function needsReview(g) {
  const reasons = [];
  if (!g) return reasons;
  const hasValues = g.feedback && Object.values(g.feedback).some((v) => Number.isInteger(v));
  if (isModeled(g.category) && !hasValues) reasons.push('keine-rueckmeldung');
  if (hasValues && g.feedbackConfirmed === false) reasons.push('unbestaetigt');
  if (g.flags?.sizeUnmatched) reasons.push('groesse');
  if (g.flags?.duplicateOf) reasons.push('duplikat');
  if (g.flags?.elasticSuggested && g.flags?.elasticWaist === undefined) reasons.push('gummizug');
  if (g.chart && chartIssues(g.chart).some((i) => i.type === 'kind-unclear' || i.type === 'kind-impossible')) reasons.push('tabelle');
  return reasons;
}

export const TABS = ['alle', 'passt', 'eng', 'weit', 'offen'];

function defaultTabOf(item, tab) {
  if (!tab || tab === 'alle') return true;
  if (tab === 'offen') return needsReview(item).length > 0;
  return fitGroup(item) === tab;
}

function searchFields(item) {
  return [item.brand, item.name, item.category, item.material, item.ownedSize, item.sizeText, item.fitNote, item.productNote, item.links ?? []];
}

const time = (item, key) => {
  const t = Date.parse(item?.[key] ?? '');
  return Number.isFinite(t) ? t : null;
};

export function sortItems(items, mode = 'neu', dateKey = 'createdAt') {
  const indexed = items.map((item, index) => ({ item, index }));
  indexed.sort((a, b) => {
    if (mode === 'az') {
      const la = foldText([a.item.brand, a.item.name].filter(Boolean).join(' '));
      const lb = foldText([b.item.brand, b.item.name].filter(Boolean).join(' '));
      return la.localeCompare(lb, 'de') || a.index - b.index;
    }
    const ta = time(a.item, dateKey);
    const tb = time(b.item, dateKey);
    if (ta === null && tb === null) return a.index - b.index;
    if (ta === null) return 1;
    if (tb === null) return -1;
    return (mode === 'alt' ? ta - tb : tb - ta) || a.index - b.index;
  });
  return indexed.map((x) => x.item);
}

function matches(item, f, { tabOf, skip }) {
  if (skip !== 'category' && f.category && item.category !== f.category) return false;
  if (skip !== 'brand' && f.brand && foldText(item.brand) !== foldText(f.brand)) return false;
  if (skip !== 'size' && f.size && String(item.ownedSize ?? '') !== f.size) return false;
  if (skip !== 'tab' && !tabOf(item, f.tab)) return false;
  return matchesQuery(f.query, searchFields(item));
}

export function applyFilters(items, f = {}, { dateKey = 'createdAt', tabOf = defaultTabOf } = {}) {
  return sortItems((items ?? []).filter((item) => matches(item, f, { tabOf })), f.sort ?? 'neu', dateKey);
}

// Zähler je Facette, berechnet ohne die eigene Facette, aber mit allen anderen.
export function facets(items, f = {}, { tabOf = defaultTabOf, tabs = TABS } = {}) {
  const list = items ?? [];
  const count = (skip, keyOf) => {
    const m = new Map();
    list.filter((item) => matches(item, f, { tabOf, skip })).forEach((item) => {
      const k = keyOf(item);
      if (k) m.set(k, (m.get(k) ?? 0) + 1);
    });
    return m;
  };
  const base = list.filter((item) => matches(item, f, { tabOf, skip: 'tab' }));
  return {
    categories: count('category', (i) => i.category),
    brands: count('brand', (i) => String(i.brand ?? '').trim()),
    sizes: count('size', (i) => String(i.ownedSize ?? '').trim()),
    tabs: Object.fromEntries(tabs.map((t) => [t, base.filter((item) => tabOf(item, t)).length])),
  };
}

// Filterwerte, die es nicht mehr gibt, zurücksetzen (sonst hängt der Filter fest).
export function sanitizeFilters(f, fc) {
  const out = { ...f };
  if (out.category && !fc.categories.get(out.category)) out.category = '';
  if (out.brand && ![...fc.brands.keys()].some((b) => foldText(b) === foldText(out.brand))) out.brand = '';
  if (out.size && !fc.sizes.get(out.size)) out.size = '';
  return out;
}

// Garderobe und Wunschliste filtern nur noch nach Suche, Sortierung und
// Kategorie. Werte aus älteren Ständen (Passform, Marke, Größe) fallen weg.
export function basicFilters(f = {}) {
  return { category: f.category ?? '', query: f.query ?? '', sort: f.sort ?? 'neu' };
}

// Kategorie-Tabs in fester Reihenfolge: „Alle“ mit der Summe, dann jede
// Kategorie mit Treffern.
export function categoryTabs(order, counts) {
  const present = order.filter((c) => counts.get(c));
  const total = present.reduce((n, c) => n + counts.get(c), 0);
  return [{ value: '', label: 'Alle', count: total }, ...present.map((c) => ({ value: c, label: c, count: counts.get(c) }))];
}
