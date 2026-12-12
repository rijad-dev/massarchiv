import { describe, it, expect } from 'vitest';
import { parseFitNote, suggestFeedback } from '../../shared/fit/notes.js';

describe('parseFitNote: Regionen und Richtung', () => {
  it('liest eine Region mit milder Richtung', () => {
    expect(parseFitNote('Brust etwas zu weit', 'T-Shirt')).toEqual({ brust: 1 });
    expect(parseFitNote('Ärmel etwas lang', 'Longsleeve')).toEqual({ aermel: 1 });
  });

  it('ordnet ein Längenwort ohne Region der Länge zu und Lob der Brust', () => {
    expect(parseFitNote('sehr gut, etwas kurz', 'T-Shirt')).toEqual({ laenge: -1, brust: 0 });
  });

  it('nimmt die ausdrückliche Stärke vor einer Zahl', () => {
    const r = parseFitNote('passt gut, aber etwas lang, ruhig 5 cm kürzer', 'Hose / Jeans');
    expect(r.laenge).toBe(1);
    expect(r.bund).toBe(0);
  });

  it('versteht den Schritt als Oberschenkel und „etwas sehr“ als mild', () => {
    expect(parseFitNote('am Schritt und leicht darunter etwas sehr eng', 'Hose / Jeans')).toEqual({ oberschenkel: -1 });
  });

  it('erfindet aus einer verneinten Aussage ohne Region nichts', () => {
    const r = parseFitNote('Hüfte etwas breit, rutscht trotzdem nicht', 'Shorts');
    expect(r).toEqual({ huefte: 1 });
  });

  it('liest mehrere Regionen getrennt', () => {
    expect(parseFitNote('Brust etwas eng, Ärmel etwas kurz', 'Hoodie / Pullover')).toEqual({ brust: -1, aermel: -1 });
  });

  it('versteht Verneinung mit Region als passt', () => {
    expect(parseFitNote('Bund nicht zu eng', 'Hose / Jeans')).toEqual({ bund: 0 });
  });

  it('liest starke Aussagen', () => {
    expect(parseFitNote('Brust viel zu weit', 'T-Shirt')).toEqual({ brust: 2 });
  });

  it('kehrt die Richtung nie um', () => {
    expect(parseFitNote('Brust fällt etwas zu weit aus', 'T-Shirt').brust).toBeGreaterThan(0);
    expect(parseFitNote('an der Brust etwas eng', 'T-Shirt').brust).toBeLessThan(0);
    expect(parseFitNote('insgesamt etwas sehr breit', 'T-Shirt').brust).toBe(1);
  });

  it('versteht Wünsche als Gegenrichtung', () => {
    expect(parseFitNote('gerne etwas länger', 'T-Shirt')).toEqual({ laenge: -1 });
  });

  it('liest bei Schuhen den Wunsch nach einer größeren Größe', () => {
    expect(parseFitNote('43 geht, 43.5 wäre angenehmer', 'Schuhe', { ownedSize: '43' })).toEqual({ fusslaenge: -1 });
  });

  it('gibt für leere Notizen und Accessoires nichts zurück', () => {
    expect(parseFitNote('', 'T-Shirt')).toEqual({});
    expect(parseFitNote('perfekt', 'Accessoires')).toEqual({});
  });
});

describe('suggestFeedback', () => {
  it('setzt bei perfekter Passform ohne Notiz nur die entscheidenden Regionen', () => {
    expect(suggestFeedback({ category: 'T-Shirt', fit: 'Perfekte Passform', fitNote: '' })).toEqual({
      brust: 0, schultern: null, laenge: null, aermel: null,
    });
  });

  it('überträgt eine nicht erklärte alte Angabe auf die entscheidenden Regionen', () => {
    expect(suggestFeedback({ category: 'Hoodie / Pullover', fit: 'Etwas locker', fitNote: '' }).brust).toBe(1);
  });

  it('nimmt eine erklärende Notiz ernst und setzt den Rest auf passt', () => {
    const r = suggestFeedback({ category: 'Hose / Jeans', fit: 'Etwas eng', fitNote: 'am Schritt etwas eng' });
    expect(r).toMatchObject({ oberschenkel: -1, bund: 0, huefte: null, laenge: null });
  });

  it('lässt bei ungetragenen Teilen alles offen', () => {
    expect(suggestFeedback({ category: 'T-Shirt', fit: 'Ungetragen / unsicher', fitNote: '' })).toEqual({
      brust: null, schultern: null, laenge: null, aermel: null,
    });
  });

  it('liefert für nicht modellierte Kategorien ein leeres Objekt', () => {
    expect(suggestFeedback({ category: 'Accessoires', fit: 'Perfekte Passform', fitNote: 'super' })).toEqual({});
  });
});
