import { describe, it, expect } from 'vitest';
import { predictFit } from '../../shared/fit/predict.js';
import { explainVerdict } from '../../shared/fit/explain.js';

let n = 0;
function garment(category, axisName, sizeValues, owned, feedback, extra = {}) {
  n += 1;
  const sizes = Object.keys(sizeValues);
  return {
    id: `p${n}`,
    brand: extra.brand ?? `Marke${n}`,
    name: extra.name ?? `Teil${n}`,
    category,
    ownedSize: owned,
    fit: 'Perfekte Passform',
    feedback,
    createdAt: `2026-08-${String(n % 28 + 1).padStart(2, '0')}T10:00:00.000Z`,
    chart: { measurements: [axisName], sizes, values: sizes.map((s) => [String(sizeValues[s])]), measureKinds: [null] },
  };
}

const chartOf = (axisName, sizeValues) => {
  const sizes = Object.keys(sizeValues);
  return { measurements: [axisName], sizes, values: sizes.map((s) => [String(sizeValues[s])]), measureKinds: [null] };
};

const jeansWardrobe = () => [
  garment('Hose / Jeans', 'Bund', { M: 82 }, 'M', { bund: 0, huefte: 0 }),
  garment('Hose / Jeans', 'Bund', { '34': 85 }, '34', { bund: 0, huefte: 0 }),
  garment('Hose / Jeans', 'Waist', { '34': 84 }, '34', { bund: 0, huefte: 0, oberschenkel: -1 }),
];

const hoodies = () => [
  garment('Hoodie / Pullover', 'Brustumfang', { M: 112 }, 'M', { brust: -1 }),
  garment('Hoodie / Pullover', 'Brustumfang', { S: 116 }, 'S', { brust: 0 }, { brand: 'Acme' }),
  garment('Hoodie / Pullover', 'Brustumfang', { M: 126 }, 'M', { brust: 1 }),
];

describe('predictFit: Jeans zwischen zwei Größen', () => {
  const product = { category: 'Hose / Jeans', chart: chartOf('Waist', { '30': 78, '32': 82, '34': 87, '36': 92 }) };

  it('schließt die viel zu weite Größe klar aus', () => {
    const v = predictFit({ wardrobe: jeansWardrobe(), product });
    const s36 = v.sizes.find((s) => s.size === '36');
    expect(s36.axes[0].probs[4]).toBeGreaterThan(0.8);
    expect(s36.verdict).toBe('passt-nicht');
  });

  it('empfiehlt 32 oder 34 und nennt die andere als Alternative', () => {
    const v = predictFit({ wardrobe: jeansWardrobe(), product });
    expect(v.hasBasis).toBe(true);
    expect(['32', '34']).toContain(v.recommended);
    expect(['32', '34']).toContain(v.alternative);
    expect(v.alternative).not.toBe(v.recommended);
  });

  it('erklärt das Dazwischen ohne Gedankenstriche', () => {
    const e = explainVerdict(predictFit({ wardrobe: jeansWardrobe(), product }), { categoryLabel: 'Jeans' });
    expect(e.between).toContain('32');
    expect(e.between).toContain('34');
    for (const line of [e.headline, ...e.lines, e.between]) {
      expect(line).not.toMatch(/[—–]/);
    }
  });
});

describe('predictFit: Konfidenz', () => {
  it('ist ohne eigene Jacke nie hoch und sagt warum', () => {
    const v = predictFit({ wardrobe: hoodies(), product: { category: 'Jacke', chart: chartOf('Chest', { M: 116, L: 122 }) } });
    expect(v.hasBasis).toBe(true);
    expect(v.confidence).not.toBe('hoch');
    expect(v.confidenceReason).toContain('Jacke');
    expect(v.tip).toBeTruthy();
  });

  it('ist mit genug eigenen Teilen hoch', () => {
    const v = predictFit({ wardrobe: hoodies(), product: { category: 'Hoodie / Pullover', chart: chartOf('Brustumfang', { M: 114, L: 118, XL: 124 }) } });
    expect(v.confidence).toBe('hoch');
    expect(v.recommended).toBe('L');
  });

  it('rechnet bei unklarer Brust-Spalte nicht, sondern fragt nach', () => {
    const v = predictFit({ wardrobe: hoodies(), product: { category: 'Hoodie / Pullover', chart: chartOf('Brust', { S: 80, M: 83, L: 86 }) } });
    expect(v.confidence).not.toBe('hoch');
    expect(v.hasBasis).toBe(false);
    expect(v.reason).toContain('„Brust“');
    expect(v.reason).toContain('unklar');
  });

  it('entscheidet Jeans nur über den Bund, die Hüfte bleibt Hinweis', () => {
    const product = {
      category: 'Hose / Jeans',
      chart: { measurements: ['Bund', 'Hüfte'], sizes: ['32', '34'], values: [['82', '94'], ['86', '98']], measureKinds: [null, null] },
    };
    const wardrobe = [
      ...jeansWardrobe(),
      garment('Hose / Jeans', 'Hüfte', { '34': 106 }, '34', { bund: 0, huefte: 0 }),
    ];
    const v = predictFit({ wardrobe, product });
    const s32 = v.sizes.find((s) => s.size === '32');
    expect(s32.axes.find((a) => a.axis === 'huefte').decisive).toBe(false);
    expect(s32.axes.find((a) => a.axis === 'bund').decisive).toBe(true);
  });
});

describe('predictFit: Nebenmaße', () => {
  it('zeigt kein Nebenmaß, das nur aus anderen Kategorien geschätzt ist', () => {
    const wardrobe = [
      ...jeansWardrobe(),
      garment('Shorts', 'Hüfte', { L: 122 }, 'L', { bund: 0, huefte: 1 }),
    ];
    const product = {
      category: 'Hose / Jeans',
      chart: { measurements: ['Bund', 'Hüfte'], sizes: ['32', '34'], values: [['82', '94'], ['86', '98']], measureKinds: [null, null] },
    };
    const v = predictFit({ wardrobe, product });
    expect(v.hasBasis).toBe(true);
    expect(v.sizes.flatMap((s) => s.axes.map((a) => a.axis))).not.toContain('huefte');
  });
});

describe('predictFit: Gummizug', () => {
  it('warnt bei vermutlichem Gummizug und gibt höchstens mittel', () => {
    const product = { category: 'Hose / Jeans', name: 'Mesh Sport Pants', chart: chartOf('Waist', { M: 82, L: 86 }) };
    const v = predictFit({ wardrobe: jeansWardrobe(), product });
    expect(v.hasBasis).toBe(true);
    expect(v.confidence).not.toBe('hoch');
    expect(v.warnings.join(' ')).toContain('Gummizug');
  });

  it('warnt bei normalen Jeans nicht', () => {
    const product = { category: 'Hose / Jeans', name: 'Raw Selvedge Denim', chart: chartOf('Waist', { M: 82, L: 86 }) };
    const v = predictFit({ wardrobe: jeansWardrobe(), product });
    expect(v.warnings.join(' ')).not.toContain('Gummizug');
  });
});

describe('predictFit: ohne Basis', () => {
  it('sagt ehrlich, wenn das Leitmaß fehlt', () => {
    const v = predictFit({ wardrobe: hoodies(), product: { category: 'Hoodie / Pullover', chart: chartOf('Länge', { M: 70, L: 72 }) } });
    expect(v.hasBasis).toBe(false);
    expect(v.reason).toContain('Brust');
    expect(v.recommended).toBeNull();
  });

  it('rechnet für Accessoires nicht', () => {
    const v = predictFit({ wardrobe: hoodies(), product: { category: 'Accessoires', chart: chartOf('Breite', { 'One Size': 10 }) } });
    expect(v.hasBasis).toBe(false);
    expect(v.reason).toBeTruthy();
  });

  it('sagt ehrlich, wenn es keine vergleichbaren Teile gibt', () => {
    const v = predictFit({ wardrobe: [], product: { category: 'T-Shirt', chart: chartOf('Brustumfang', { M: 104 }) } });
    expect(v.hasBasis).toBe(false);
    expect(v.reason).toMatch(/Rückmeldung|vergleichbar/);
  });
});

describe('predictFit: Marken-Gedächtnis', () => {
  it('listet Teile derselben Marke und Kategorie', () => {
    const v = predictFit({ wardrobe: hoodies(), product: { category: 'Hoodie / Pullover', brand: 'ACME', chart: chartOf('Brustumfang', { S: 116 }) } });
    expect(v.brandMemory).toHaveLength(1);
    expect(v.brandMemory[0]).toMatchObject({ ownedSize: 'S', fit: 'Perfekte Passform' });
  });
});

describe('explainVerdict', () => {
  it('formuliert eine fehlende Basis als eine klare Zeile', () => {
    const e = explainVerdict({ hasBasis: false, reason: 'Für Accessoires gibt es keine Passform-Rechnung.' });
    expect(e.headline).toBe('Keine Einschätzung');
    expect(e.lines).toEqual(['Für Accessoires gibt es keine Passform-Rechnung.']);
  });

  it('nennt Zahlen mit deutschem Komma', () => {
    const v = predictFit({ wardrobe: hoodies(), product: { category: 'Hoodie / Pullover', chart: chartOf('Brustumfang', { L: 118.5 }) } });
    const e = explainVerdict(v);
    expect(e.lines.join(' ')).toContain('118,5');
  });
});
