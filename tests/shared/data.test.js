import { describe, it, expect } from 'vitest';
import { CATEGORIES, emptyChart, isTemplateChart } from '../../shared/categories.js';
import { validateGarment, validateHistoryEntry, validateProfile, validateAppSettings } from '../../shared/schema.js';
import { migrateGarment, migrateHistoryEntry, migrateAll } from '../../shared/migrate.js';
import { parseTableText } from '../../shared/tablepaste.js';

const v1Garment = (over = {}) => ({
  id: 'a1',
  brand: 'Marke',
  name: 'Jeans',
  category: 'Hose / Jeans',
  material: '100% Cotton',
  ownedSize: 'M',
  fit: 'Perfekte Passform',
  fitNote: 'Sitzt sehr gut, bloß minimal lang',
  productNote: '',
  links: [],
  images: [],
  thumbnail: null,
  createdAt: '2026-01-15T10:00:00.000Z',
  chart: {
    measurements: ['Waist', 'Total length'],
    sizes: ['S', 'M-46', 'L'],
    values: [['80', '104'], ['84', '106'], ['88', '108']],
    measureKinds: [null, null],
  },
  ...over,
});

describe('categories', () => {
  it('kennt neun Kategorien und leere Vorlagen', () => {
    expect(CATEGORIES).toHaveLength(9);
    const c = emptyChart('T-Shirt');
    expect(c.columns.map((col) => col.axis)).toEqual(['brust', 'laenge', 'schulterbreite']);
    expect(isTemplateChart(c)).toBe(true);
    expect(emptyChart('Accessoires')).toBeNull();
  });
});

describe('migrateGarment', () => {
  it('bringt ein Teil ins Format v2', () => {
    const g = migrateGarment(v1Garment(), { now: '2026-12-12T10:00:00.000Z' });
    expect(g.schemaVersion).toBe(2);
    expect(g.chart.columns.map((c) => c.axis)).toEqual(['bund', 'laenge']);
    expect(g.ownedSize).toBe('M-46');
    expect(g.feedback).toMatchObject({ bund: 0, laenge: 1 });
    expect(g.feedbackConfirmed).toBe(false);
    expect(g.fit).toBe('Perfekte Passform');
    expect(g.updatedAt).toBe('2026-12-12T10:00:00.000Z');
    expect(g.createdAt).toBe('2026-01-15T10:00:00.000Z');
  });

  it('übernimmt Labels aus der lokalen Datei', () => {
    const g = migrateGarment(v1Garment(), { labels: { a1: { bund: -1, huefte: null, oberschenkel: null, laenge: 0 } } });
    expect(g.feedback.bund).toBe(-1);
  });

  it('ist idempotent', () => {
    const once = migrateGarment(v1Garment(), { now: 'x' });
    expect(migrateGarment(once, { now: 'y' })).toBe(once);
  });

  it('markiert eine nicht zuordenbare Größe statt sie zu verlieren', () => {
    const g = migrateGarment(v1Garment({ ownedSize: 'W99' }));
    expect(g.ownedSize).toBeNull();
    expect(g.sizeText).toBe('W99');
    expect(g.flags.sizeUnmatched).toBe(true);
  });

  it('entfernt leere Vorlagen und behält freie Größen bei Accessoires', () => {
    const g = migrateGarment(v1Garment({
      category: 'Accessoires', ownedSize: '100cm', fitNote: '',
      chart: { measurements: ['Bund', 'Hüfte'], sizes: ['S', 'M'], values: [['', ''], ['', '']], measureKinds: [null, null] },
    }));
    expect(g.chart).toBeNull();
    expect(g.sizeText).toBe('100cm');
    expect(g.ownedSize).toBeNull();
    expect(g.feedback).toBeNull();
  });

  it('schlägt Gummizug nur vor', () => {
    const g = migrateGarment(v1Garment({ category: 'Shorts', name: 'Mesh Trainingsshorts' }));
    expect(g.flags.elasticSuggested).toBe(true);
    expect(g.flags.elasticWaist).toBeUndefined();
  });
});

describe('migrateHistoryEntry', () => {
  it('behält das alte Ergebnis und rechnet neu', () => {
    const wardrobe = [migrateGarment(v1Garment())];
    const h = migrateHistoryEntry({
      id: 'h1', date: '2026-08-01T10:00:00.000Z', brand: 'X', name: 'Y', category: 'Hose / Jeans', material: '',
      chart: { measurements: ['Waist'], sizes: ['30', '32'], values: [['84'], ['88']], measureKinds: [null] },
      result: { empfohleneGroesse: '32', confidence: 'hoch' },
      images: [], links: [],
    }, { wardrobe, now: '2026-12-12T10:00:00.000Z' });
    expect(h.schemaVersion).toBe(2);
    expect(h.legacyResult).toEqual({ empfohleneGroesse: '32', confidence: 'hoch' });
    expect(h.result).toBeUndefined();
    expect(h.check.engineVersion).toBe('2.0.0');
    expect(['30', '32']).toContain(h.check.recommended);
  });
});

describe('migrateAll', () => {
  it('markiert Duplikate am jüngeren Eintrag', () => {
    const a = v1Garment({ id: 'a', createdAt: '2026-07-01T00:00:00.000Z' });
    const b = v1Garment({ id: 'b', createdAt: '2026-07-02T00:00:00.000Z' });
    const out = migrateAll({ wardrobe: [b, a], history: [], trash: [] }, { now: 'n' });
    const mb = out.wardrobe.find((g) => g.id === 'b');
    expect(mb.flags.duplicateOf).toBe('a');
    expect(out.wardrobe.find((g) => g.id === 'a').flags.duplicateOf).toBeUndefined();
  });
});

describe('validateGarment', () => {
  it('akzeptiert ein migriertes Teil', () => {
    const r = validateGarment(migrateGarment(v1Garment()));
    expect(r.ok).toBe(true);
  });

  it('lehnt kaputte Daten mit Gründen ab', () => {
    const r = validateGarment({ id: '', category: 'Raumschiff', feedback: { brust: 7 }, links: ['javascript:alert(1)'] });
    expect(r.ok).toBe(false);
    expect(r.errors.join(' ')).toMatch(/id/);
    expect(r.errors.join(' ')).toMatch(/Kategorie/);
    expect(r.errors.join(' ')).toMatch(/Rückmeldung/);
    expect(r.errors.join(' ')).toMatch(/Link/);
  });

  it('lehnt eine Wertematrix ab, die nicht zu Größen und Spalten passt', () => {
    const g = migrateGarment(v1Garment());
    const broken = { ...g, chart: { ...g.chart, values: [['1']] } };
    expect(validateGarment(broken).ok).toBe(false);
  });
});

describe('weitere Validierung', () => {
  it('prüft Verlaufseinträge, Steckbrief und Einstellungen', () => {
    expect(validateHistoryEntry({ id: 'h', date: 'kein Datum', category: 'T-Shirt' }).ok).toBe(false);
    expect(validateProfile({ groesse: '176', lengthPref: 'kuerzer' }).ok).toBe(true);
    expect(validateProfile({ lengthPref: 'irgendwas' }).ok).toBe(false);
    expect(validateProfile([]).ok).toBe(false);
    expect(validateAppSettings({ llm: { provider: 'anthropic' } }).ok).toBe(true);
    expect(validateAppSettings({ llm: { provider: 'hacker' } }).ok).toBe(false);
  });
});

describe('parseTableText', () => {
  it('liest eine aus dem Shop kopierte Tabelle (Tabs)', () => {
    const chart = parseTableText('Größe\tBrust\tLänge\nS\t52\t70\nM\t55\t72\n', { category: 'T-Shirt' });
    expect(chart.sizes).toEqual(['S', 'M']);
    expect(chart.columns.map((c) => c.axis)).toEqual(['brust', 'laenge']);
    expect(chart.values).toEqual([['52', '70'], ['55', '72']]);
  });

  it('liest Semikolon-CSV und quer liegende Tabellen', () => {
    const csv = parseTableText('Size;Chest;Length\nS;100;70\nM;106;72', { category: 'T-Shirt' });
    expect(csv.sizes).toEqual(['S', 'M']);
    const transposed = parseTableText('Größe\tS\tM\tL\nBrust\t100\t106\t112\nLänge\t70\t72\t74', { category: 'T-Shirt' });
    expect(transposed.sizes).toEqual(['S', 'M', 'L']);
    expect(transposed.columns.map((c) => c.axis)).toEqual(['brust', 'laenge']);
    expect(transposed.values[2]).toEqual(['112', '74']);
  });

  it('gibt bei Unlesbarem null zurück', () => {
    expect(parseTableText('Hallo Welt', { category: 'T-Shirt' })).toBeNull();
    expect(parseTableText('', { category: 'T-Shirt' })).toBeNull();
  });
});
