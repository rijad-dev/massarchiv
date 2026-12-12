import { describe, it, expect } from 'vitest';
import {
  detectKind,
  detectUnit,
  detectChartType,
  fromLegacyChart,
  normalizeChart,
  readChart,
  chartIssues,
} from '../../shared/fit/chart.js';

const legacy = (measurements, sizes, rows, measureKinds) => ({ measurements, sizes, values: rows, measureKinds });

describe('detectKind: halb oder ganz', () => {
  it('erkennt flach gemessene Brust an den Werten', () => {
    expect(detectKind('brust', [52, 55, 58, 61], 'Brust')).toEqual({ kind: 'flach', certainty: 'sicher' });
  });

  it('erkennt Brustumfänge an den Werten', () => {
    expect(detectKind('brust', [100, 106, 112], 'Brust')).toEqual({ kind: 'umfang', certainty: 'sicher' });
  });

  it('nimmt eine Halb-Kennzeichnung im Spaltennamen ernst', () => {
    expect(detectKind('brust', [52, 55, 58, 61], '1/2 Brust')).toEqual({ kind: 'flach', certainty: 'sicher' });
  });

  it('nennt einen Bund im Überlappungsbereich unklar, statt zu raten', () => {
    expect(detectKind('bund', [56, 58, 60, 62, 64], 'Taille').certainty).toBe('unklar');
  });

  it('erkennt eindeutige Bund-Umfänge', () => {
    expect(detectKind('bund', [82, 86, 91, 96], 'Waist')).toEqual({ kind: 'umfang', certainty: 'sicher' });
  });

  it('glaubt einem Umfang-Header nicht, wenn die Werte flach sind', () => {
    expect(detectKind('huefte', [60, 62, 64, 66], 'Hip circumference')).toEqual({ kind: 'flach', certainty: 'wahrscheinlich' });
  });

  it('glaubt einem Breite-Header nicht, wenn die Werte schon Umfänge sind', () => {
    expect(detectKind('bund', [78, 82, 86, 90], 'WAIST WIDTH')).toEqual({ kind: 'umfang', certainty: 'wahrscheinlich' });
  });

  it('hat für Längen keine Halb/Ganz-Frage', () => {
    expect(detectKind('laenge', [68, 70, 72], 'Länge')).toEqual({ kind: null, certainty: null });
  });
});

describe('detectUnit', () => {
  it('erkennt Innensohlen in Millimetern', () => {
    expect(detectUnit('innensohle', [266, 273, 279], 'Innensohlenlänge', ['42', '43', '44'])).toBe('mm');
  });

  it('erkennt Zoll, wenn Bundwerte den Größenlabels entsprechen', () => {
    expect(detectUnit('bund', [30, 32, 34], 'Waist', ['30', '32', '34'])).toBe('inch');
  });

  it('erkennt Zoll am Spaltennamen', () => {
    expect(detectUnit('brust', [40, 42, 44], 'Chest (inch)', ['S', 'M', 'L'])).toBe('inch');
  });

  it('bleibt sonst bei Zentimetern', () => {
    expect(detectUnit('bund', [78, 82, 87, 92], 'Waist', ['30', '32', '34', '36'])).toBe('cm');
  });
});

describe('fromLegacyChart', () => {
  it('ordnet Spalten zu und markiert Unbekanntes als ignoriert', () => {
    const c = fromLegacyChart(
      legacy(['Waistline', 'Height', 'Hipline', 'Thigh (1/2CM)', 'C'], ['30', '32'], [['80', '60', '118', '30', 'x'], ['84', '61', '122', '31', 'y']]),
      { category: 'Shorts' },
    );
    expect(c.columns.map((col) => col.axis)).toEqual(['bund', 'laenge', 'huefte', 'oberschenkel', null]);
    expect(c.columns[3]).toMatchObject({ kind: 'flach', kindSource: 'sicher' });
    expect(c.columns[4].ignored).toBe(true);
    expect(c.chartType).toBe('kleidung');
  });

  it('korrigiert ein unmögliches Flach-Kennzeichen und meldet es', () => {
    const c = fromLegacyChart(
      legacy(['Brustkorb'], ['S', 'M', 'L'], [['108'], ['114'], ['120']], ['flach']),
      { category: 'Longsleeve' },
    );
    expect(c.columns[0]).toMatchObject({ kind: 'umfang', kindSource: 'korrigiert' });
    expect(chartIssues(c).map((i) => i.type)).toContain('kind-impossible');
  });

  it('übernimmt plausible Nutzer-Kennzeichen', () => {
    const c = fromLegacyChart(legacy(['Brust'], ['S', 'M'], [['54'], ['57']], ['flach']), { category: 'T-Shirt' });
    expect(c.columns[0]).toMatchObject({ kind: 'flach', kindSource: 'user' });
  });
});

describe('readChart', () => {
  it('rechnet Millimeter-Innensohlen in Zentimeter', () => {
    const c = fromLegacyChart(legacy(['Innensohlenlänge'], ['43', '44'], [['276'], ['283']]), { category: 'Schuhe' });
    expect(readChart(c).axes.innensohle['44'].value).toBeCloseTo(28.3, 5);
  });

  it('verdoppelt flache Bereiche, ohne sie zu zerstören', () => {
    const c = fromLegacyChart(legacy(['1/2 Brust'], ['M'], [['48-50.5']]), { category: 'T-Shirt' });
    expect(readChart(c).axes.brust.M).toMatchObject({ min: 96, max: 101, value: 98.5, isRange: true });
  });

  it('nimmt bei doppelter Achse die erste Spalte', () => {
    const c = fromLegacyChart(legacy(['Bund', 'Waist (stretched)'], ['M'], [['84', '100']]), { category: 'Shorts' });
    expect(readChart(c).axes.bund.M.value).toBe(84);
  });

  it('gibt Unklarheit an die Werte weiter', () => {
    const c = fromLegacyChart(legacy(['Taille'], ['M', 'L', 'XL', '2XL', '3XL'], [['56'], ['58'], ['60'], ['62'], ['64']]), { category: 'Shorts' });
    expect(readChart(c).axes.bund['2XL'].unclear).toBe(true);
  });

  it('liest auch Altformat direkt', () => {
    expect(readChart(legacy(['Brustumfang'], ['M'], [['110']])).axes.brust.M.value).toBe(110);
  });
});

describe('detectChartType', () => {
  it('erkennt eine Körpermaß-Tabelle', () => {
    const c = fromLegacyChart(
      legacy(['Körpergröße', 'Brust', 'Taille'], ['S', 'M', 'L'], [['164-170', '88-96', '76-84'], ['170-176', '96-104', '84-92'], ['176-182', '104-112', '92-100']]),
      { category: 'T-Shirt' },
    );
    expect(c.chartType).toBe('koerper');
    expect(detectChartType(c)).toBe('koerper');
  });
});

describe('chartIssues', () => {
  it('meldet einen Lesefehler-Ausreißer an der richtigen Größe', () => {
    const c = fromLegacyChart(legacy(['Länge'], ['S', 'M', 'L', 'XL'], [['50'], ['52'], ['68'], ['56']]), { category: 'T-Shirt' });
    const outlier = chartIssues(c).find((i) => i.type === 'outlier');
    expect(outlier).toMatchObject({ column: 0, size: 'L' });
  });

  it('meldet doppelt gelesene Spalten', () => {
    const c = fromLegacyChart(legacy(['Länge', 'Ärmel'], ['S', 'M'], [['70', '70'], ['72', '72']]), { category: 'Longsleeve' });
    expect(chartIssues(c).find((i) => i.type === 'duplicate-column')).toMatchObject({ column: 1 });
  });

  it('meldet unbekannte und unklare Spalten', () => {
    const c = fromLegacyChart(legacy(['Taille', 'C'], ['M', 'L', 'XL'], [['58', '1'], ['60', '2'], ['62', '3']]), { category: 'Shorts' });
    const types = chartIssues(c).map((i) => i.type);
    expect(types).toContain('unknown-column');
    expect(types).toContain('kind-unclear');
  });

  it('meldet eine leere Tabelle', () => {
    expect(chartIssues(fromLegacyChart(legacy(['Brust'], ['S'], [['']]), { category: 'T-Shirt' })).map((i) => i.type)).toContain('empty');
  });
});

describe('normalizeChart', () => {
  it('ist idempotent und behält Nutzerentscheidungen', () => {
    const once = normalizeChart(legacy(['Taille'], ['M', 'L', 'XL'], [['58'], ['60'], ['62']]), { category: 'Shorts' });
    once.columns[0] = { ...once.columns[0], kind: 'umfang', kindSource: 'user' };
    const twice = normalizeChart(once, { category: 'Shorts' });
    expect(normalizeChart(twice, { category: 'Shorts' })).toEqual(twice);
    expect(twice.columns[0]).toMatchObject({ kind: 'umfang', kindSource: 'user' });
  });

  it('gleicht die Wertematrix an Größen und Spalten an', () => {
    const c = normalizeChart({ chartType: 'kleidung', sizes: ['S', 'M'], columns: [{ name: 'Brust' }], values: [['100']] }, { category: 'T-Shirt' });
    expect(c.values).toEqual([['100'], ['']]);
  });
});
