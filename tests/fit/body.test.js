import { describe, it, expect } from 'vitest';
import { estimateBody, predictBodyChart } from '../../shared/fit/body.js';
import { predictFit } from '../../shared/fit/predict.js';

const bodyChart = {
  measurements: ['Körpergröße', 'Brust', 'Taille'],
  sizes: ['S', 'M', 'L'],
  values: [['164-170', '88-96', '76-84'], ['170-176', '96-104', '84-92'], ['176-182', '104-112', '92-100']],
  measureKinds: [null, null, null],
};

const tee = {
  id: 't1', brand: 'A', name: 'Shirt', category: 'T-Shirt', ownedSize: 'M', fit: 'Etwas locker', feedback: { brust: 1 },
  chart: { measurements: ['Brustumfang'], sizes: ['M'], values: [['106']], measureKinds: [null] },
};

describe('estimateBody', () => {
  it('nimmt Maßband-Werte aus dem Steckbrief als stärksten Hinweis', () => {
    const b = estimateBody([], { brustumfang: '100' });
    expect(b.brust.source).toBe('massband');
    expect(b.brust.ideal).toBeCloseTo(100, 0);
    expect(b.bund).toBeUndefined();
  });

  it('lernt aus einem passenden Teil mit Körpermaß-Tabelle', () => {
    const owned = { id: 'k1', category: 'T-Shirt', ownedSize: 'M', feedback: { brust: 0 }, chart: bodyChart };
    const b = estimateBody([owned], {});
    expect(b.brust.source).toBe('garderobe');
    expect(b.brust.ideal).toBeGreaterThan(96);
    expect(b.brust.ideal).toBeLessThan(104);
  });

  it('liefert ohne Körperdaten nichts', () => {
    expect(estimateBody([tee], {})).toEqual({});
  });
});

describe('predictBodyChart', () => {
  it('sagt ohne Körperdaten ehrlich keine Einschätzung', () => {
    const v = predictBodyChart({ wardrobe: [tee], profile: {}, product: { category: 'T-Shirt', chart: bodyChart } });
    expect(v.hasBasis).toBe(false);
    expect(v.reason).toContain('Körpermaß');
  });

  it('empfiehlt die Größe, deren Bereich das Körpermaß enthält', () => {
    const v = predictBodyChart({ wardrobe: [], profile: { brustumfang: '100' }, product: { category: 'T-Shirt', chart: bodyChart } });
    expect(v.hasBasis).toBe(true);
    expect(v.recommended).toBe('M');
    expect(v.sizes.find((s) => s.size === 'M').verdict).toBe('passt');
    expect(v.chartType).toBe('koerper');
  });

  it('vergleicht nie mit Kleidungsmaßen', () => {
    const v = predictBodyChart({ wardrobe: [tee], profile: { brustumfang: '100' }, product: { category: 'T-Shirt', chart: bodyChart } });
    expect(v.windows).toEqual({});
    expect(v.body.brust.source).toBe('massband');
  });
});

describe('explainVerdict mit Körpermaß-Tabelle', () => {
  it('nennt Bereich und Körpermaß statt eines Kleidungs-Ideals', async () => {
    const { explainVerdict } = await import('../../shared/fit/explain.js');
    const v = predictBodyChart({ wardrobe: [], profile: { brustumfang: '100' }, product: { category: 'T-Shirt', chart: bodyChart } });
    const line = explainVerdict(v).lines[0];
    expect(line).toContain('96 bis 104');
    expect(line).toContain('Körpermaß');
    expect(line).not.toMatch(/[—–]/);
  });
});

describe('predictFit mit Körpermaß-Tabelle', () => {
  it('leitet an das Körper-Modell weiter', () => {
    const v = predictFit({ wardrobe: [tee], profile: { brustumfang: '100' }, product: { category: 'T-Shirt', chart: bodyChart } });
    expect(v.chartType).toBe('koerper');
    expect(v.recommended).toBe('M');
  });
});
