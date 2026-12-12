import { describe, it, expect } from 'vitest';
import {
  regionsFor,
  decisiveRegions,
  regionAxes,
  axisRegion,
  deriveOverallFit,
  legacyFitToValue,
  valueLabel,
  isModeled,
} from '../../shared/fit/feedback.js';

describe('Regionen je Kategorie', () => {
  it('kennt Oberteile, Hosen und Schuhe', () => {
    expect(regionsFor('Hoodie / Pullover')).toEqual(['brust', 'schultern', 'laenge', 'aermel']);
    expect(regionsFor('Hose / Jeans')).toEqual(['bund', 'huefte', 'oberschenkel', 'laenge']);
    expect(regionsFor('Schuhe')).toEqual(['fusslaenge', 'fussbreite']);
    expect(regionsFor('Accessoires')).toEqual([]);
    expect(regionsFor('Unbekannt')).toEqual([]);
  });

  it('kennt die entscheidenden Regionen', () => {
    expect(decisiveRegions('T-Shirt')).toEqual(['brust']);
    expect(decisiveRegions('Hose / Jeans')).toEqual(['bund']);
    expect(decisiveRegions('Shorts')).toEqual(['bund']);
    expect(decisiveRegions('Schuhe')).toEqual(['fusslaenge']);
  });

  it('modelliert keine Accessoires', () => {
    expect(isModeled('Accessoires')).toBe(false);
    expect(isModeled('Sonstiges')).toBe(false);
    expect(isModeled('Jacke')).toBe(true);
  });
});

describe('Region und Achse', () => {
  it('bildet Regionen auf Achsen ab', () => {
    expect(regionAxes('laenge', 'T-Shirt')).toEqual(['laenge']);
    expect(regionAxes('laenge', 'Shorts')).toEqual(['beininnenlaenge', 'laenge']);
    expect(regionAxes('fusslaenge', 'Schuhe')).toEqual(['innensohle', 'aussenlaenge']);
    expect(regionAxes('schultern', 'Jacke')).toEqual(['schulterbreite']);
    expect(regionAxes('fussbreite', 'Schuhe')).toEqual([]);
  });

  it('findet die Region zu einer Achse', () => {
    expect(axisRegion('beininnenlaenge', 'Hose / Jeans')).toBe('laenge');
    expect(axisRegion('brust', 'Jacke')).toBe('brust');
    expect(axisRegion('saum', 'Hose / Jeans')).toBeNull();
  });
});

describe('Gesamt-Passform', () => {
  it('nimmt die schlechteste entscheidende Region', () => {
    expect(deriveOverallFit({ brust: 0, laenge: 1 }, 'T-Shirt')).toBe('Perfekte Passform');
    expect(deriveOverallFit({ brust: -1 }, 'T-Shirt')).toBe('Etwas eng');
    expect(deriveOverallFit({ bund: 0, huefte: -2 }, 'Hose / Jeans')).toBe('Zu eng');
    expect(deriveOverallFit({ bund: 1, huefte: -1 }, 'Hose / Jeans')).toBe('Etwas eng');
  });

  it('ist ohne Rückmeldung ungetragen', () => {
    expect(deriveOverallFit(null, 'T-Shirt')).toBe('Ungetragen / unsicher');
    expect(deriveOverallFit({ laenge: 1 }, 'T-Shirt')).toBe('Ungetragen / unsicher');
  });

  it('übersetzt die alten Passform-Angaben', () => {
    expect(legacyFitToValue('Perfekte Passform')).toBe(0);
    expect(legacyFitToValue('Etwas eng')).toBe(-1);
    expect(legacyFitToValue('Zu weit')).toBe(2);
    expect(legacyFitToValue('Ungetragen / unsicher')).toBeNull();
    expect(legacyFitToValue(undefined)).toBeNull();
  });

  it('beschriftet Werte passend zur Region', () => {
    expect(valueLabel('brust', -1)).toBe('etwas eng');
    expect(valueLabel('laenge', 1)).toBe('etwas lang');
    expect(valueLabel('aermel', -2)).toBe('zu kurz');
    expect(valueLabel('bund', 0)).toBe('passt');
    expect(valueLabel('bund', null)).toBe('offen');
  });
});
