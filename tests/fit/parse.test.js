import { describe, it, expect } from 'vitest';
import { parseMeasureValue, normalizeSizeLabel, matchOwnedSize } from '../../shared/fit/parse.js';

describe('parseMeasureValue: übernommene Fälle', () => {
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

  it('gibt bei unlesbaren Werten null zurück, niemals 0', () => {
    expect(parseMeasureValue('')).toBeNull();
    expect(parseMeasureValue('   ')).toBeNull();
    expect(parseMeasureValue(null)).toBeNull();
    expect(parseMeasureValue(undefined)).toBeNull();
    expect(parseMeasureValue('keine Angabe')).toBeNull();
    expect(parseMeasureValue('—')).toBeNull();
    expect(parseMeasureValue(NaN)).toBeNull();
  });
});

describe('parseMeasureValue: neue Fälle', () => {
  it('liest gemischte Brüche statt sie für einen Bereich zu halten', () => {
    expect(parseMeasureValue('32 1/2')).toMatchObject({ value: 32.5, isRange: false });
    expect(parseMeasureValue('32½')).toMatchObject({ value: 32.5, isRange: false });
  });

  it('erkennt Doppel-Einheiten cm/Zoll und nimmt den Zentimeter-Wert', () => {
    expect(parseMeasureValue('81/32')).toMatchObject({ value: 81, isRange: false });
  });

  it('liest weitere Bereichs-Schreibweisen', () => {
    expect(parseMeasureValue('48~50')).toMatchObject({ min: 48, max: 50, isRange: true });
    expect(parseMeasureValue('48 bis 50')).toMatchObject({ min: 48, max: 50, isRange: true });
  });

  it('verwirft Toleranzangaben und negative Werte', () => {
    expect(parseMeasureValue('±1')).toBeNull();
    expect(parseMeasureValue('-5')).toBeNull();
  });
});

describe('normalizeSizeLabel', () => {
  it('vereinheitlicht Schreibweisen', () => {
    expect(normalizeSizeLabel(' xxl ')).toBe('2XL');
    expect(normalizeSizeLabel('XXXL')).toBe('3XL');
    expect(normalizeSizeLabel('W32')).toBe('32');
    expect(normalizeSizeLabel('43-44')).toBe('43 44');
    expect(normalizeSizeLabel('EU 46')).toBe('46');
  });
});

describe('matchOwnedSize', () => {
  it('findet exakte und groß/klein abweichende Treffer', () => {
    expect(matchOwnedSize('M', ['S', 'M', 'L'])).toBe('M');
    expect(matchOwnedSize('m', ['S', 'M'])).toBe('M');
  });

  it('ordnet Kombi-Labels zu', () => {
    expect(matchOwnedSize('M', ['XS-42', 'S-44', 'M-46'])).toBe('M-46');
    expect(matchOwnedSize('S', ['XS-42', 'S-44'])).toBe('S-44');
  });

  it('verwechselt S nie mit XS', () => {
    expect(matchOwnedSize('S', ['XS-42', 'M-46'])).toBeNull();
  });

  it('gleicht Trennzeichen, W-Präfix und XXL-Schreibweisen an', () => {
    expect(matchOwnedSize('43-44', ['41/42', '43/44'])).toBe('43/44');
    expect(matchOwnedSize('W32', ['30', '32'])).toBe('32');
    expect(matchOwnedSize('XXL', ['XL', '2XL'])).toBe('2XL');
  });

  it('bevorzugt bei W/L-Größen den Bund als erstes Token', () => {
    expect(matchOwnedSize('32', ['30/32', '32/34'])).toBe('32/34');
  });

  it('liefert null ohne Treffer oder ohne Größe', () => {
    expect(matchOwnedSize('', ['S', 'M'])).toBeNull();
    expect(matchOwnedSize(null, ['S', 'M'])).toBeNull();
    expect(matchOwnedSize('100cm', ['S', 'M'])).toBeNull();
    expect(matchOwnedSize('M', [])).toBeNull();
  });
});
