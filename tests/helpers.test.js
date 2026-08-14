import { describe, it, expect } from 'vitest';
import {
  uid,
  emptyChart,
  matchesQuery,
  linkLabel,
  normalizeUrl,
  chartToPlain,
  pickThumbnail,
  articleKey,
  groupHistory,
  CATEGORIES,
  DEFAULT_SIZES,
} from '../src/utils/helpers.js';

describe('uid', () => {
  it('liefert kurze, unterschiedliche IDs', () => {
    const a = uid();
    const b = uid();
    expect(typeof a).toBe('string');
    expect(a.length).toBeGreaterThan(0);
    expect(a).not.toBe(b);
  });
});

describe('emptyChart', () => {
  it('nutzt die Maße der Kategorie und die Standard-Größen', () => {
    const chart = emptyChart('Shorts');
    expect(chart.measurements).toEqual(CATEGORIES['Shorts']);
    expect(chart.sizes).toEqual(DEFAULT_SIZES);
    expect(chart.values).toHaveLength(DEFAULT_SIZES.length);
    expect(chart.values[0]).toHaveLength(CATEGORIES['Shorts'].length);
    expect(chart.values.flat().every(v => v === '')).toBe(true);
  });

  it('nutzt kategorie-spezifische Größen (Schuhe)', () => {
    const chart = emptyChart('Schuhe');
    expect(chart.sizes).toEqual(['41', '42', '43', '44']);
  });

  it('fällt bei unbekannter Kategorie auf Sonstiges zurück', () => {
    const chart = emptyChart('Gibt es nicht');
    expect(chart.measurements).toEqual(CATEGORIES['Sonstiges']);
  });
});

describe('matchesQuery', () => {
  it('leere Suche trifft immer', () => {
    expect(matchesQuery('', 'Zara')).toBe(true);
    expect(matchesQuery(null, 'Zara')).toBe(true);
  });

  it('sucht case-insensitiv als Substring', () => {
    expect(matchesQuery('zar', 'Zara', 'Shorts')).toBe(true);
    expect(matchesQuery('SHORTS', 'Zara', 'Shorts')).toBe(true);
    expect(matchesQuery('nike', 'Zara', 'Shorts')).toBe(false);
  });

  it('durchsucht auch String-Arrays und ignoriert null-Felder', () => {
    expect(matchesQuery('example', null, ['https://example.com'])).toBe(true);
    expect(matchesQuery('x', null, undefined, [])).toBe(false);
  });
});

describe('linkLabel', () => {
  it('zeigt nur den Hostnamen ohne www', () => {
    expect(linkLabel('https://www.zalando.de/shorts-123')).toBe('zalando.de');
  });

  it('fällt bei ungültiger URL auf den Rohtext zurück', () => {
    expect(linkLabel('kein link')).toBe('kein link');
  });
});

describe('normalizeUrl', () => {
  it('ergänzt fehlendes Protokoll', () => {
    expect(normalizeUrl('zalando.de/x')).toBe('https://zalando.de/x');
  });

  it('lässt vorhandenes Protokoll unverändert', () => {
    expect(normalizeUrl('http://example.com')).toBe('http://example.com');
    expect(normalizeUrl('HTTPS://example.com')).toBe('HTTPS://example.com');
  });

  it('leerer Input bleibt leer', () => {
    expect(normalizeUrl('')).toBe('');
    expect(normalizeUrl(null)).toBe('');
  });
});

describe('chartToPlain', () => {
  it('wandelt das Chart-Modell in {Größe: {Maß: Zahl}} um', () => {
    const chart = {
      measurements: ['Bund', 'Länge'],
      sizes: ['M', 'L'],
      values: [
        ['80', '100'],
        ['84', ''],
      ],
    };
    expect(chartToPlain(chart)).toEqual({
      M: { Bund: 80, 'Länge': 100 },
      L: { Bund: 84 },
    });
  });

  it('überspringt leere Größen-Zeilen', () => {
    const chart = {
      measurements: ['Bund'],
      sizes: ['M', '', '  '],
      values: [['80'], ['84'], ['88']],
    };
    expect(Object.keys(chartToPlain(chart))).toEqual(['M']);
  });

  it('behält Bereichsangaben (von–bis) als String, reine Zahlen als Zahl', () => {
    const chart = {
      measurements: ['Brust', 'Länge'],
      sizes: ['M'],
      values: [['96-101', ' 70 ']],
    };
    expect(chartToPlain(chart)).toEqual({
      M: { Brust: '96-101', 'Länge': 70 },
    });
  });
});

describe('pickThumbnail', () => {
  it('bevorzugt ein als produkt markiertes Bild', () => {
    const imgs = [
      { id: 'a', group: 'galerie' },
      { id: 'b', kind: 'produkt', group: 'analyse' },
    ];
    expect(pickThumbnail(imgs).id).toBe('b');
  });

  it('nimmt sonst das erste Nicht-Analyse-Bild', () => {
    const imgs = [
      { id: 'x', group: 'analyse' },
      { id: 'y', group: 'galerie' },
    ];
    expect(pickThumbnail(imgs).id).toBe('y');
  });

  it('nimmt Altbestand ohne group (gilt als Galerie)', () => {
    expect(pickThumbnail([{ id: 'o1' }, { id: 'o2' }]).id).toBe('o1');
  });

  it('fällt auf das erste Bild zurück, wenn alles Analyse ist', () => {
    const imgs = [{ id: 'x', group: 'analyse' }, { id: 'z', group: 'analyse' }];
    expect(pickThumbnail(imgs).id).toBe('x');
  });

  it('liefert null bei leerer/fehlender Liste', () => {
    expect(pickThumbnail([])).toBe(null);
    expect(pickThumbnail()).toBe(null);
  });
});

describe('articleKey', () => {
  it('ist groß-/kleinschreib- und leerraumunabhängig gleich', () => {
    const a = articleKey({ brand: 'Gucci', name: 'Shorts', category: 'Shorts' });
    const b = articleKey({ brand: '  gucci ', name: 'SHORTS', category: 'shorts' });
    expect(a).toBe(b);
  });

  it('unterscheidet verschiedene Artikel', () => {
    const a = articleKey({ brand: 'Gucci', name: 'Shorts', category: 'Shorts' });
    const b = articleKey({ brand: 'Prada', name: 'Shorts', category: 'Shorts' });
    expect(a).not.toBe(b);
  });

  it('verwechselt keine Feldgrenzen (Marke "Nike Air"/Name "" ≠ "Nike"/"Air")', () => {
    const a = articleKey({ brand: 'Nike Air', name: '', category: 'Schuhe' });
    const b = articleKey({ brand: 'Nike', name: 'Air', category: 'Schuhe' });
    expect(a).not.toBe(b);
  });
});

describe('groupHistory', () => {
  it('bündelt gleiche Artikel über Lücken hinweg, neueste zuerst', () => {
    // Eingabe wie der Verlauf: neueste zuerst.
    const list = [
      { id: 'g2', brand: 'Gucci', name: 'Shorts', category: 'Shorts', date: '2026-07-27' },
      { id: 'x', brand: 'Prada', name: 'Tee', category: 'T-Shirt', date: '2026-07-26' },
      { id: 'g1', brand: 'gucci', name: 'shorts', category: 'shorts', date: '2026-07-01' },
    ];
    const groups = groupHistory(list);
    expect(groups).toHaveLength(2);
    // Der Gucci-Stapel steht oben (letzte Aktivität) und bündelt beide Versuche.
    expect(groups[0].entries.map(e => e.id)).toEqual(['g2', 'g1']);
    expect(groups[0].brand).toBe('Gucci'); // Kopf = neuester Eintrag
    // Prada bleibt ein eigener Stapel mit einem Versuch.
    expect(groups[1].entries.map(e => e.id)).toEqual(['x']);
  });

  it('liefert [] bei leerer/fehlender Eingabe', () => {
    expect(groupHistory([])).toEqual([]);
    expect(groupHistory()).toEqual([]);
  });
});
