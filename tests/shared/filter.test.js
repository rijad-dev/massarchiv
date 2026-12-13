import { describe, it, expect } from 'vitest';
import { foldText, matchesQuery, applyFilters, facets, sanitizeFilters, sortItems, fitGroup, needsReview, basicFilters, categoryTabs } from '../../shared/filter.js';

const g = (id, over = {}) => ({
  id,
  brand: 'Marke',
  name: 'Teil',
  category: 'T-Shirt',
  ownedSize: 'M',
  feedback: { brust: 0 },
  feedbackConfirmed: true,
  createdAt: `2026-07-${String(10 + Number(id.replace(/\D/g, '') || 0)).padStart(2, '0')}T10:00:00.000Z`,
  ...over,
});

describe('Suche', () => {
  it('faltet Umlaute und ß', () => {
    expect(foldText('Stüssy Straße')).toBe('stussy strasse');
  });

  it('findet ohne Umlaut und über mehrere Felder', () => {
    const item = g('a1', { brand: 'Stüssy', name: 'Bermuda Shorts' });
    expect(matchesQuery('stussy', [item.brand, item.name])).toBe(true);
    expect(matchesQuery('stussy bermuda', [item.brand, item.name])).toBe(true);
    expect(matchesQuery('stussy jacke', [item.brand, item.name])).toBe(false);
    expect(matchesQuery('  ', [item.brand])).toBe(true);
  });

  it('findet auch mit ae, oe und ue statt Umlaut', () => {
    expect(matchesQuery('groessen', ['Größen fallen klein'])).toBe(true);
    expect(matchesQuery('stuessy', ['Stüssy'])).toBe(true);
    expect(matchesQuery('muenchen', ['München'])).toBe(true);
  });
});

describe('Tabs und Prüf-Warteschlange', () => {
  it('ordnet die Passform einer Gruppe zu', () => {
    expect(fitGroup(g('a', { feedback: { brust: -1 } }))).toBe('eng');
    expect(fitGroup(g('b', { feedback: { brust: 2 } }))).toBe('weit');
    expect(fitGroup(g('c', { feedback: null, fit: 'Ungetragen / unsicher' }))).toBe('offen');
  });

  it('nennt Gründe für „Offen“', () => {
    expect(needsReview(g('a', { feedbackConfirmed: false }))).toContain('unbestaetigt');
    expect(needsReview(g('b', { flags: { sizeUnmatched: true } }))).toContain('groesse');
    expect(needsReview(g('c'))).toEqual([]);
  });
});

describe('applyFilters und facets', () => {
  const items = [
    g('a1', { category: 'T-Shirt', brand: 'Nord' }),
    g('a2', { category: 'Jacke', brand: 'Nord', feedback: { brust: -1 } }),
    g('a3', { category: 'Jacke', brand: 'Süd', feedbackConfirmed: false }),
  ];

  it('kombiniert Kategorie, Marke, Tab und Suche', () => {
    expect(applyFilters(items, { category: 'Jacke' }).map((x) => x.id)).toEqual(['a3', 'a2']);
    expect(applyFilters(items, { brand: 'nord' }).map((x) => x.id)).toEqual(['a2', 'a1']);
    expect(applyFilters(items, { tab: 'eng' }).map((x) => x.id)).toEqual(['a2']);
    expect(applyFilters(items, { tab: 'offen' }).map((x) => x.id)).toEqual(['a3']);
    expect(applyFilters(items, { query: 'sud' }).map((x) => x.id)).toEqual(['a3']);
  });

  it('zählt Facetten nach der Suche', () => {
    const f = facets(items, { query: 'nord' });
    expect(f.categories.get('Jacke')).toBe(1);
    expect(f.categories.get('T-Shirt')).toBe(1);
    expect(f.tabs.alle).toBe(2);
  });

  it('setzt verschwundene Filterwerte zurück', () => {
    const f = facets(items, {});
    expect(sanitizeFilters({ category: 'Shorts', brand: 'Nord' }, f)).toEqual({ category: '', brand: 'Nord' });
  });
});

describe('sortItems', () => {
  it('stellt Einträge ohne Datum immer ans Ende', () => {
    const items = [g('a1'), { ...g('a2'), createdAt: undefined }, g('a3')];
    expect(sortItems(items, 'neu').map((x) => x.id)).toEqual(['a3', 'a1', 'a2']);
    expect(sortItems(items, 'alt').map((x) => x.id)).toEqual(['a1', 'a3', 'a2']);
  });

  it('sortiert alphabetisch ohne „undefined“', () => {
    const items = [g('a1', { brand: 'Zeta' }), g('a2', { brand: undefined, name: 'Anorak' }), g('a3', { brand: 'Alpha' })];
    expect(sortItems(items, 'az').map((x) => x.id)).toEqual(['a3', 'a2', 'a1']);
  });
});

describe('Nur Suche, Sortierung und Kategorie', () => {
  it('lässt alte Filterwerte (Passform, Marke, Größe) außen vor', () => {
    const stored = { category: 'Shorts', query: 'mesh', sort: 'az', brand: 'Stüssy', size: 'M', tab: 'eng', list: 'wunsch' };
    expect(basicFilters(stored)).toEqual({ category: 'Shorts', query: 'mesh', sort: 'az' });
  });

  it('filtert damit nicht mehr nach Marke oder Passform', () => {
    const items = [g('a1', { brand: 'Stüssy' }), g('a2', { brand: 'Andere', feedback: { brust: -2 } })];
    const out = applyFilters(items, basicFilters({ brand: 'Stüssy', tab: 'passt', query: '', sort: 'neu', category: '' }));
    expect(out.map((i) => i.id).sort()).toEqual(['a1', 'a2']);
  });

  it('baut Kategorie-Tabs in fester Reihenfolge mit Summe unter „Alle“', () => {
    const counts = new Map([['Shorts', 2], ['T-Shirt', 3]]);
    expect(categoryTabs(['T-Shirt', 'Hoodie', 'Shorts'], counts)).toEqual([
      { value: '', label: 'Alle', count: 5 },
      { value: 'T-Shirt', label: 'T-Shirt', count: 3 },
      { value: 'Shorts', label: 'Shorts', count: 2 },
    ]);
  });
});
