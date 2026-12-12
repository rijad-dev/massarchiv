import { describe, it, expect } from 'vitest';
import { canonicalAxis, axisLabel, axisClassOf, AXIS_CLASS } from '../../shared/fit/axes.js';

const axisOf = (name, opts) => canonicalAxis(name, opts).axis;

describe('canonicalAxis: bekannte Maße', () => {
  it.each([
    ['Bundweite', 'bund'],
    ['WAIST WIDTH', 'bund'],
    ['Taillenumfang', 'bund'],
    ['Talje', 'bund'],
    ['腰围', 'bund'],
    ['Hip circumference', 'huefte'],
    ['Gesäß', 'huefte'],
    ['臀围', 'huefte'],
    ['Brustumfang', 'brust'],
    ['Brustkorb', 'brust'],
    ['Pit to pit', 'brust'],
    ['胸围', 'brust'],
    ['Beinöffnung / Saumweite', 'saum'],
    ['Leg opening', 'saum'],
    ['Fußweite', 'saum'],
    ['Thigh (1/2CM)', 'oberschenkel'],
    ['Oberschenkelumfang', 'oberschenkel'],
    ['大腿围', 'oberschenkel'],
    ['Schulterbreite', 'schulterbreite'],
    ['肩宽', 'schulterbreite'],
    ['Ärmellänge', 'aermellaenge'],
    ['Ärmelänge', 'aermellaenge'],
    ['Ärmellänge ab Schulter', 'aermellaenge'],
    ['sleeve', 'aermellaenge'],
    ['袖长', 'aermellaenge'],
    ['Schrittlänge', 'beininnenlaenge'],
    ['Inseam', 'beininnenlaenge'],
    ['Beinlänge', 'beininnenlaenge'],
    ['前浪', 'leibhoehe'],
    ['Front rise', 'leibhoehe'],
    ['Innensohlenlänge', 'innensohle'],
    ['Kleiderlänge', 'laenge'],
    ['TOTAL LENGTH', 'laenge'],
    ['Länge ab Schulter', 'laenge'],
    ['Shoulder to hem', 'laenge'],
    ['衣长', 'laenge'],
    ['Spleen circumference', 'umfang'],
  ])('%s → %s', (name, expected) => {
    expect(axisOf(name)).toBe(expected);
  });
});

describe('canonicalAxis: Ausschlüsse und Fehlzuordnungen', () => {
  it.each(['Ärmelweite', 'Ärmelöffnung', 'Sleeve width', 'Bundhöhe', 'Unterbrust', 'Ärmelsaum', 'Kragenweite', 'C', 'Maß A', 'Europäische Größen', ''])(
    '%s wird keiner Achse zugeordnet',
    (name) => {
      const res = canonicalAxis(name);
      expect(res.axis).toBeNull();
      expect(res.bodyMeasure).toBe(false);
    },
  );
});

describe('canonicalAxis: Körpermaß-Spalten', () => {
  it.each(['Empfohlene Körpergröße (cm)', 'Empfohlenes Gewicht (kg)', 'Gewicht', '身高', 'Empfohlene Höhe'])(
    '%s ist ein Körpermaß, keine Kleidungs-Achse',
    (name) => {
      expect(canonicalAxis(name)).toEqual({ axis: null, bodyMeasure: true });
    },
  );

  it('Height mit Kleidungswerten ist eine Länge', () => {
    expect(canonicalAxis('Height', { values: [62, 64, 65, 66] })).toEqual({ axis: 'laenge', bodyMeasure: false });
  });

  it('Height mit Werten einer Körpergröße ist ein Körpermaß', () => {
    expect(canonicalAxis('Höhe', { values: [165, 170, 175, 180] })).toEqual({ axis: null, bodyMeasure: true });
  });
});

describe('canonicalAxis: kategorieabhängig', () => {
  it('Außenlänge bei Schuhen ist die Schuh-Außenlänge', () => {
    expect(axisOf('Außenlänge', { category: 'Schuhe' })).toBe('aussenlaenge');
  });

  it('Außenlänge bei Hosen ist die Gesamtlänge', () => {
    expect(axisOf('Außenlänge', { category: 'Hose / Jeans' })).toBe('laenge');
  });

  it('Schuhlänge bei Schuhen ist die Außenlänge', () => {
    expect(axisOf('Schuhlänge', { category: 'Schuhe' })).toBe('aussenlaenge');
  });
});

describe('Achsen-Metadaten', () => {
  it('liefert Label und Klasse', () => {
    expect(axisLabel('brust')).toBe('Brust');
    expect(axisClassOf('brust')).toBe(AXIS_CLASS.UMFANG);
    expect(axisClassOf('schulterbreite')).toBe(AXIS_CLASS.BREITE);
    expect(axisClassOf('beininnenlaenge')).toBe(AXIS_CLASS.LAENGE);
    expect(axisClassOf('gibtsnicht')).toBeNull();
    expect(axisLabel('gibtsnicht')).toBe('gibtsnicht');
  });
});
