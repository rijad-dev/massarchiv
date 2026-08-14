import { describe, it, expect } from 'vitest';
import {
  canonicalAxis,
  axisClassOf,
  parseMeasureValue,
  median,
  detectMeasureKind,
  resolveMeasureKind,
  toFullCircumference,
  readChart,
  syncMeasureKinds,
  AXIS_CLASS,
} from '../src/utils/measurements.js';

describe('canonicalAxis', () => {
  it.each([
    ['Bund', 'bund'],
    ['Bundweite', 'bund'],
    ['Waist', 'bund'],
    ['waist width', 'bund'],
    ['Taille', 'bund'],
    ['Hüfte', 'huefte'],
    ['Huefte', 'huefte'],
    ['Hip', 'huefte'],
    ['Brustumfang', 'brust'],
    ['Chest', 'brust'],
    ['Oberweite', 'brust'],
    ['1/2 Brust', 'brust'],
    ['Schulterbreite', 'schulterbreite'],
    ['Shoulder', 'schulterbreite'],
    ['Ärmellänge', 'aermellaenge'],
    ['Sleeve length', 'aermellaenge'],
    ['Beininnenlänge', 'beininnenlaenge'],
    ['Inseam', 'beininnenlaenge'],
    ['Schrittlänge', 'schrittlaenge'],
    ['Länge', 'laenge'],
    ['Length', 'laenge'],
    ['Innensohlenlänge', 'innensohle'],
    ['Saumweite', 'saum'],
  ])('ordnet „%s" der Achse %s zu', (name, axis) => {
    expect(canonicalAxis(name)).toBe(axis);
  });

  it('lässt Ärmellänge nicht auf die allgemeine Länge fallen', () => {
    expect(canonicalAxis('Ärmellänge')).toBe('aermellaenge');
    expect(canonicalAxis('Beininnenlänge')).toBe('beininnenlaenge');
  });

  it('gibt bei unbekannten Namen null zurück statt falsch zuzuordnen', () => {
    expect(canonicalAxis('A')).toBeNull();
    expect(canonicalAxis('Maß B')).toBeNull();
    expect(canonicalAxis('')).toBeNull();
    expect(canonicalAxis(null)).toBeNull();
    expect(canonicalAxis(undefined)).toBeNull();
  });

  it('kennt die Maß-Klasse jeder Achse', () => {
    expect(axisClassOf('bund')).toBe(AXIS_CLASS.UMFANG);
    expect(axisClassOf('schulterbreite')).toBe(AXIS_CLASS.BREITE);
    expect(axisClassOf('laenge')).toBe(AXIS_CLASS.LAENGE);
    expect(axisClassOf('gibtsnicht')).toBeNull();
  });
});

describe('parseMeasureValue', () => {
  it('liest einfache Zahlen', () => {
    expect(parseMeasureValue('82')).toMatchObject({ value: 82, isRange: false });
    expect(parseMeasureValue(86)).toMatchObject({ value: 86, isRange: false });
    expect(parseMeasureValue('  70  ')).toMatchObject({ value: 70 });
  });

  it('versteht das deutsche Dezimalkomma', () => {
    expect(parseMeasureValue('82,5')).toMatchObject({ value: 82.5 });
    expect(parseMeasureValue('82.5')).toMatchObject({ value: 82.5 });
  });

  it('entfernt Einheiten', () => {
    expect(parseMeasureValue('82 cm')).toMatchObject({ value: 82 });
    expect(parseMeasureValue('82cm')).toMatchObject({ value: 82 });
  });

  it('rechnet Zoll in Zentimeter um', () => {
    expect(parseMeasureValue('32"').value).toBeCloseTo(81.28, 2);
    expect(parseMeasureValue('32 inch').value).toBeCloseTo(81.28, 2);
    expect(parseMeasureValue('32"').isInch).toBe(true);
  });

  it('liest Bereiche und liefert die Mitte', () => {
    expect(parseMeasureValue('96-101')).toMatchObject({ value: 98.5, min: 96, max: 101, isRange: true });
    expect(parseMeasureValue('80/82')).toMatchObject({ value: 81, min: 80, max: 82, isRange: true });
    expect(parseMeasureValue('96–101')).toMatchObject({ value: 98.5, isRange: true });
  });

  it('dreht verkehrt herum notierte Bereiche um', () => {
    expect(parseMeasureValue('101-96')).toMatchObject({ min: 96, max: 101 });
  });

  it('gibt bei unlesbaren Werten null zurück — niemals 0', () => {
    expect(parseMeasureValue('')).toBeNull();
    expect(parseMeasureValue('   ')).toBeNull();
    expect(parseMeasureValue(null)).toBeNull();
    expect(parseMeasureValue(undefined)).toBeNull();
    expect(parseMeasureValue('keine Angabe')).toBeNull();
    expect(parseMeasureValue('—')).toBeNull();
    expect(parseMeasureValue(NaN)).toBeNull();
  });
});

describe('median', () => {
  it('rechnet bei ungerader und gerader Anzahl', () => {
    expect(median([1, 5, 3])).toBe(3);
    expect(median([1, 2, 3, 4])).toBe(2.5);
    expect(median([])).toBeNaN();
  });
});

describe('detectMeasureKind', () => {
  it('erkennt flach gemessene Umfänge am niedrigen Median', () => {
    expect(detectMeasureKind('Brustumfang', [52, 54, 56, 58])).toBe('flach');
    expect(detectMeasureKind('Bund', [38, 40, 42, 44])).toBe('flach');
  });

  it('erkennt echte Umfänge', () => {
    expect(detectMeasureKind('Brustumfang', [104, 108, 112])).toBe('umfang');
    expect(detectMeasureKind('Bund', [80, 86, 92])).toBe('umfang');
  });

  it('vertraut einer ausdrücklichen Halb-Angabe im Namen', () => {
    expect(detectMeasureKind('1/2 Brust', [104, 108])).toBe('flach');
    expect(detectMeasureKind('Bund flach', [90, 95])).toBe('flach');
  });

  it('behandelt Breiten und Längen nie als flach', () => {
    expect(detectMeasureKind('Schulterbreite', [42, 44, 46])).toBe('umfang');
    expect(detectMeasureKind('Länge', [68, 70, 72])).toBe('umfang');
  });

  it('meldet ohne Werte „unbekannt"', () => {
    expect(detectMeasureKind('Bund', [])).toBe('unbekannt');
  });
});

describe('resolveMeasureKind', () => {
  const chart = (over = {}) => ({
    measurements: ['Bund'],
    sizes: ['S', 'M'],
    values: [['40'], ['42']],
    ...over,
  });

  it('nimmt das gespeicherte Kennzeichen und markiert es als sicher', () => {
    expect(resolveMeasureKind(chart({ measureKinds: ['umfang'] }), 0)).toEqual({ kind: 'umfang', assumed: false });
    expect(resolveMeasureKind(chart({ measureKinds: ['flach'] }), 0)).toEqual({ kind: 'flach', assumed: false });
  });

  it('schätzt bei Altbestand ohne Kennzeichen und markiert das', () => {
    expect(resolveMeasureKind(chart(), 0)).toEqual({ kind: 'flach', assumed: true });
    expect(resolveMeasureKind(chart({ measureKinds: [null] }), 0)).toEqual({ kind: 'flach', assumed: true });
  });
});

describe('toFullCircumference', () => {
  it('verdoppelt nur flach gemessene Umfänge', () => {
    expect(toFullCircumference(43, 'flach', AXIS_CLASS.UMFANG)).toBe(86);
    expect(toFullCircumference(86, 'umfang', AXIS_CLASS.UMFANG)).toBe(86);
    expect(toFullCircumference(45, 'flach', AXIS_CLASS.BREITE)).toBe(45);
    expect(toFullCircumference(70, 'flach', AXIS_CLASS.LAENGE)).toBe(70);
  });
});

describe('readChart', () => {
  it('liest Größen und Achsen mit Vollumfang-Normalisierung', () => {
    const chart = {
      measurements: ['Bund', 'Hüfte'],
      sizes: ['S', 'M', 'L'],
      values: [['80', '98'], ['86', '104'], ['92', '110']],
      measureKinds: ['umfang', 'umfang'],
    };
    const read = readChart(chart);
    expect(read.sizes).toEqual(['S', 'M', 'L']);
    expect(read.axes.bund.M.value).toBe(86);
    expect(read.axes.huefte.L.value).toBe(110);
    expect(read.assumedAxes).toEqual([]);
  });

  it('rechnet eine flach gemessene Spalte hoch', () => {
    const read = readChart({
      measurements: ['Bund'],
      sizes: ['M'],
      values: [['43']],
      measureKinds: ['flach'],
    });
    expect(read.axes.bund.M.value).toBe(86);
  });

  it('überspringt Spalten ohne erkennbare Achse', () => {
    const read = readChart({
      measurements: ['A', 'Bund'],
      sizes: ['M'],
      values: [['12', '86']],
      measureKinds: [null, 'umfang'],
    });
    expect(Object.keys(read.axes)).toEqual(['bund']);
  });

  it('merkt sich geschätzte Umfangs-Achsen für den „unklar"-Hinweis', () => {
    const read = readChart({
      measurements: ['Bund'],
      sizes: ['M'],
      values: [['86']],
    });
    expect(read.assumedAxes).toEqual(['bund']);
    expect(read.axes.bund.M.assumed).toBe(true);
  });

  it('übersteht leere und kaputte Tabellen', () => {
    expect(readChart(null)).toEqual({ sizes: [], axes: {}, assumedAxes: [] });
    expect(readChart({})).toEqual({ sizes: [], axes: {}, assumedAxes: [] });
    expect(() => readChart({ measurements: ['Bund'], sizes: ['M'], values: [] })).not.toThrow();
  });

  it('lässt leere Zellen einfach weg', () => {
    const read = readChart({
      measurements: ['Bund'],
      sizes: ['S', 'M'],
      values: [[''], ['86']],
      measureKinds: ['umfang'],
    });
    expect(read.axes.bund.S).toBeUndefined();
    expect(read.axes.bund.M.value).toBe(86);
  });
});

describe('syncMeasureKinds', () => {
  it('füllt fehlende Einträge auf und kappt überzählige', () => {
    expect(syncMeasureKinds({ measurements: ['a', 'b', 'c'], measureKinds: ['umfang'] }).measureKinds)
      .toEqual(['umfang', null, null]);
    expect(syncMeasureKinds({ measurements: ['a'], measureKinds: ['umfang', 'flach'] }).measureKinds)
      .toEqual(['umfang']);
  });

  it('kommt ohne vorhandenes Feld aus', () => {
    expect(syncMeasureKinds({ measurements: ['a', 'b'] }).measureKinds).toEqual([null, null]);
    expect(syncMeasureKinds({}).measureKinds).toEqual([]);
  });
});
