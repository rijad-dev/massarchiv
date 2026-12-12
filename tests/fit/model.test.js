import { describe, it, expect } from 'vitest';
import { estimateIdeal, buildObservations, fitWindows } from '../../shared/fit/model.js';
import { findDuplicates } from '../../shared/fit/duplicates.js';
import { offsetPrior, thresholdsFor } from '../../shared/fit/config.js';

let n = 0;
// Ein Teil im Altformat, wie es heute in der Datenbank steht.
function garment(category, axisName, sizeValues, owned, feedback, extra = {}) {
  n += 1;
  const sizes = Object.keys(sizeValues);
  return {
    id: `g${n}`,
    brand: extra.brand ?? `Marke${n}`,
    name: extra.name ?? `Teil${n}`,
    category,
    ownedSize: owned,
    fit: extra.fit ?? 'Perfekte Passform',
    feedback,
    flags: extra.flags,
    createdAt: extra.createdAt ?? `2026-07-${String(n).padStart(2, '0')}T10:00:00.000Z`,
    chart: { measurements: [axisName], sizes, values: sizes.map((s) => [String(sizeValues[s])]), measureKinds: [null] },
  };
}

describe('estimateIdeal', () => {
  it('findet das Pulli-Ideal zwischen eng, perfekt und weit', () => {
    const r = estimateIdeal([{ x: 112, label: -1 }, { x: 116, label: 0 }, { x: 126, label: 1 }], { axis: 'brust' });
    expect(r.ideal).toBeGreaterThan(117);
    expect(r.ideal).toBeLessThan(118);
    expect(r.sd).toBeLessThan(1.5);
  });

  it('schätzt aus zwei lockeren Shirts eine obere Grenze', () => {
    const r = estimateIdeal([{ x: 102, label: 1 }, { x: 107, label: 1 }], { axis: 'brust' });
    expect(r.ideal).toBeGreaterThan(97.5);
    expect(r.ideal).toBeLessThan(99);
  });

  it('findet das Bund-Ideal aus drei passenden Jeans', () => {
    const r = estimateIdeal([{ x: 82, label: 0 }, { x: 85, label: 0 }, { x: 84, label: 0 }], { axis: 'bund' });
    expect(r.ideal).toBeGreaterThan(82.9);
    expect(r.ideal).toBeLessThan(83.9);
  });

  it('lässt sich von einem einzelnen Lesefehler nicht wegziehen', () => {
    const clean = estimateIdeal([{ x: 82, label: 0 }, { x: 85, label: 0 }, { x: 84, label: 0 }], { axis: 'bund' });
    const noisy = estimateIdeal([{ x: 82, label: 0 }, { x: 85, label: 0 }, { x: 84, label: 0 }, { x: 58, label: 0 }], { axis: 'bund' });
    expect(Math.abs(noisy.ideal - clean.ideal)).toBeLessThan(1.5);
  });
});

describe('buildObservations', () => {
  it('nimmt die Rückmeldung pro Region und die zugeordnete Größe', () => {
    const g = garment('Hose / Jeans', 'Bund', { 'XS-42': 76, 'M-46': 84 }, 'M', { bund: 0, huefte: 0, laenge: 1 });
    const obs = buildObservations([g]);
    expect(obs).toHaveLength(1);
    expect(obs[0]).toMatchObject({ axis: 'bund', x: 84, label: 0, weight: 1 });
  });

  it('nutzt ohne Regionen-Rückmeldung die alte Angabe schwächer', () => {
    const g = garment('T-Shirt', 'Brustumfang', { M: 102 }, 'M', undefined, { fit: 'Etwas locker' });
    const [o] = buildObservations([g]);
    expect(o).toMatchObject({ axis: 'brust', label: 1 });
    expect(o.weight).toBeLessThan(1);
  });

  it('überspringt Körpermaß-Tabellen und nicht modellierte Kategorien', () => {
    const acc = garment('Accessoires', 'Breite', { M: 10 }, 'M', null);
    expect(buildObservations([acc])).toHaveLength(0);
  });
});

describe('findDuplicates', () => {
  it('erkennt denselben Eintrag mit anders geschriebenem Spaltennamen', () => {
    const a = garment('Hose / Jeans', 'WAIST WIDTH', { M: 82 }, 'M', { bund: 0 }, { brand: 'X', name: 'Selvedge Straight' });
    const b = garment('Hose / Jeans', 'Waist Width', { M: 82 }, 'M', { bund: 0 }, { brand: 'X', name: 'Selvedge Straight' });
    const d = findDuplicates([b, a]);
    expect(d.get(b.id)).toBe(a.id);
    expect(d.has(a.id)).toBe(false);
  });
});

describe('fitWindows', () => {
  const hoodies = () => [
    garment('Hoodie / Pullover', 'Brustumfang', { M: 112 }, 'M', { brust: -1 }),
    garment('Hoodie / Pullover', 'Brustumfang', { S: 116 }, 'S', { brust: 0 }),
    garment('Hoodie / Pullover', 'Brustumfang', { M: 126 }, 'M', { brust: 1 }),
  ];
  const tees = () => [
    garment('T-Shirt', 'Brustumfang', { M: 102 }, 'M', { brust: 1 }),
    garment('T-Shirt', 'Brustumfang', { L: 107 }, 'L', { brust: 1 }),
  ];

  it('lässt Pullis die Shirt-Größe nicht hochziehen', () => {
    const w = fitWindows([...hoodies(), ...tees()], 'T-Shirt');
    expect(w.brust.ideal).toBeLessThan(102);
    expect(w.brust.nSame).toBe(2);
  });

  it('schätzt eine Kategorie ohne eigene Daten über den Versatz und markiert das', () => {
    const w = fitWindows(hoodies(), 'Jacke');
    expect(w.brust.transferred).toBe(true);
    expect(w.brust.nSame).toBe(0);
    expect(w.brust.ideal).toBeGreaterThan(117);
    expect(w.brust.sd).toBeGreaterThan(3);
  });

  it('lässt weite Shorts-Hüften keine Jeans kippen', () => {
    const wardrobe = [
      garment('Shorts', 'Hüfte', { L: 122 }, 'L', { huefte: 0 }),
      garment('Shorts', 'Hüfte', { L: 122 }, 'L', { huefte: 0 }, { name: 'Andere' }),
      garment('Hose / Jeans', 'Hüfte', { '34': 106 }, '34', { huefte: 0 }),
    ];
    const w = fitWindows(wardrobe, 'Hose / Jeans');
    expect(w.huefte.ideal).toBeGreaterThan(103);
    expect(w.huefte.ideal).toBeLessThan(109);
  });

  it('nimmt Gummizug-Bünde nicht in den festen Bund', () => {
    const jeans = [
      garment('Hose / Jeans', 'Bund', { M: 82 }, 'M', { bund: 0 }),
      garment('Hose / Jeans', 'Bund', { L: 85 }, 'L', { bund: 0 }),
    ];
    const elastic = garment('Shorts', 'Bund', { L: 66 }, 'L', { bund: 0 }, { flags: { elasticWaist: true } });
    expect(fitWindows([...jeans, elastic], 'Hose / Jeans').bund.ideal).toBeCloseTo(fitWindows(jeans, 'Hose / Jeans').bund.ideal, 5);
  });

  it('zählt Duplikate nur einmal', () => {
    const a = garment('Hose / Jeans', 'Bund', { M: 82 }, 'M', { bund: 0 }, { brand: 'X', name: 'Raw' });
    const b = garment('Hose / Jeans', 'Bund', { M: 82 }, 'M', { bund: 0 }, { brand: 'X', name: 'Raw' });
    expect(fitWindows([a, b], 'Hose / Jeans').bund.n).toBe(1);
  });
});

describe('unklare Spalten', () => {
  it('fließen nicht in die Schätzung ein', () => {
    const elasticGuess = garment('Shorts', 'Taille', { M: 56, L: 59, XL: 61 }, 'XL', { bund: 0 });
    expect(buildObservations([elasticGuess])).toHaveLength(0);
  });
});

describe('thresholdsFor', () => {
  it('lässt Pullis und Jacken nach oben mehr Luft als Shirts', () => {
    expect(thresholdsFor('brust', 'Hoodie / Pullover')[3]).toBeGreaterThan(thresholdsFor('brust', 'T-Shirt')[3]);
    expect(thresholdsFor('brust', 'Jacke')).toEqual(thresholdsFor('brust', 'Hoodie / Pullover'));
    expect(thresholdsFor('bund')).toEqual(thresholdsFor('bund', 'Shorts'));
  });
});

describe('offsetPrior', () => {
  it('ist symmetrisch und kennt keine Schulter-Übertragung', () => {
    expect(offsetPrior('brust', 'T-Shirt', 'Hoodie / Pullover')).toEqual({ delta: 12, sd: 8 });
    expect(offsetPrior('brust', 'Hoodie / Pullover', 'T-Shirt')).toEqual({ delta: -12, sd: 8 });
    expect(offsetPrior('schulterbreite', 'T-Shirt', 'Jacke')).toBeNull();
  });
});
