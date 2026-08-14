// Das Passform-Modell: ausschließlich Zahlen und Zuordnungstabellen.
//
// Bewusst von der Rechenlogik (sizeMatch.js) getrennt — das hier sind die Werte,
// die man nach ein paar Fehlgriffen nachjustiert. Sie sollen an einer Stelle
// lesbar sein, ohne den Algorithmus zu verstehen.
//
// Grundlage der Zahlen: Bei Umfängen liegt eine Konfektionsstufe (S→M→L)
// üblicherweise 4-6 cm auseinander. „Etwas eng" ist also grob eine halbe Stufe
// zu klein, „zu eng" eine ganze. Die Ease-Werte decken sich mit der bereits im
// Steckbrief hinterlegten Faustregel (ProfileModal: „Hosenbund oft nur 1-3 cm").

import { AXIS_CLASS } from './measurements';

// Wie weit muss ein neues Kleidungsstück vom getragenen abweichen, damit es
// passt? Positiv = das Zielmaß liegt ÜBER dem Maß des Referenzstücks.
//
// Lesart: Ein Teil, das „etwas eng" sitzt, ist rund eine halbe Größenstufe zu
// klein — das ideale Stück wäre also 2,5 cm weiter.
export const FIT_DELTA_CM = {
  [AXIS_CLASS.UMFANG]: {
    'Perfekte Passform': 0,
    'Etwas eng': +2.5,
    'Zu eng': +5.0,
    'Etwas locker': -2.5,
    'Zu weit': -5.0,
  },
  [AXIS_CLASS.BREITE]: {
    'Perfekte Passform': 0,
    'Etwas eng': +1.0,
    'Zu eng': +2.0,
    'Etwas locker': -1.0,
    'Zu weit': -2.0,
  },
  // Längen: „eng" oder „weit" sagt nichts über die Länge aus — keine Korrektur.
  [AXIS_CLASS.LAENGE]: {
    'Perfekte Passform': 0,
    'Etwas eng': 0,
    'Zu eng': 0,
    'Etwas locker': 0,
    'Zu weit': 0,
  },
};

// Passform-Angaben, die als Referenz taugen. „Ungetragen / unsicher" fehlt hier
// bewusst und wird ausgeschlossen — genau wie in der Steckbrief-Ermittlung.
export const USABLE_FITS = Object.keys(FIT_DELTA_CM[AXIS_CLASS.UMFANG]);

// Verlässlichkeit einer Passform-Rückmeldung. „Perfekt" ist die beste Auskunft,
// „zu eng/zu weit" nur eine grobe Richtung.
export const FIT_WEIGHT = {
  'Perfekte Passform': 1.0,
  'Etwas eng': 0.7,
  'Etwas locker': 0.7,
  'Zu eng': 0.45,
  'Zu weit': 0.45,
};

// Stretch verschiebt das Zielmaß: Ein dehnbares Referenzstück darf enger
// ausfallen als ein starres. Differenz der Stretch-Werte × diesen Betrag.
export const STRETCH_EASE_CM = {
  [AXIS_CLASS.UMFANG]: 3.0,
  [AXIS_CLASS.BREITE]: 0,
  [AXIS_CLASS.LAENGE]: 0,
};

// Wie weit darf ein Kandidat vom Ziel abweichen, bevor er ausscheidet?
// Nach unten streng (zu klein ist unrettbar), nach oben großzügig.
export const TOLERANCE_CM = {
  under: { [AXIS_CLASS.UMFANG]: 2.0, [AXIS_CLASS.BREITE]: 1.5, [AXIS_CLASS.LAENGE]: 4.0 },
  over: { [AXIS_CLASS.UMFANG]: 6.0, [AXIS_CLASS.BREITE]: 3.0, [AXIS_CLASS.LAENGE]: 5.0 },
};

// Zusätzlicher Spielraum nach unten bei dehnbarem Material (× stretchScore).
export const STRETCH_TOLERANCE_BONUS_CM = 3.0;

// Ab dieser Spanne zwischen den Referenz-Zielen gelten sie als widersprüchlich.
export const CONFLICT_SPREAD_CM = {
  [AXIS_CLASS.UMFANG]: 6.0,
  [AXIS_CLASS.BREITE]: 3.0,
  [AXIS_CLASS.LAENGE]: 8.0,
};

// Das Maß, an dem eine Größe in erster Linie hängt.
export const PRIMARY_AXIS = {
  'Shorts': 'bund',
  'Hose / Jeans': 'bund',
  'T-Shirt': 'brust',
  'Longsleeve': 'brust',
  'Hoodie / Pullover': 'brust',
  'Jacke': 'brust',
  'Schuhe': 'innensohle',
  'Accessoires': null,
  'Sonstiges': null,
};

// Achsen, bei denen „zu klein" nicht zu retten ist — nur hier greift die harte
// Sperre. Eine zu kurze Ärmellänge ist ärgerlich, ein zu enger Bund unbrauchbar.
export const LIMITING_AXES = new Set(['bund', 'huefte', 'brust', 'innensohle', 'saum']);

// Welche Achsen sind zwischen zwei Kategorien übertragbar? Eine Shorts sagt
// etwas über den Bund einer Jeans, aber nichts über deren Beinlänge.
// Schuhe, Accessoires und Sonstiges bleiben bewusst außen vor.
const RELATED_AXES = {
  'Shorts|Hose / Jeans': ['bund', 'huefte'],
  'T-Shirt|Longsleeve': ['brust', 'schulterbreite', 'laenge'],
  'T-Shirt|Hoodie / Pullover': ['brust', 'schulterbreite'],
  'T-Shirt|Jacke': ['brust', 'schulterbreite'],
  'Longsleeve|Hoodie / Pullover': ['brust', 'schulterbreite', 'aermellaenge'],
  'Longsleeve|Jacke': ['brust', 'schulterbreite', 'aermellaenge'],
  'Hoodie / Pullover|Jacke': ['brust', 'schulterbreite', 'aermellaenge'],
};

// Gewicht einer Referenz nach Kategorie-Nähe.
export const CATEGORY_WEIGHT = { same: 1.0, related: 0.6 };

// Gewicht der Achsen bei der Gesamtbewertung eines Kandidaten.
export const AXIS_WEIGHT = { primary: 3, [AXIS_CLASS.UMFANG]: 2, [AXIS_CLASS.BREITE]: 1.5, [AXIS_CLASS.LAENGE]: 1 };

// Abschläge auf das Referenz-Gewicht bei unsicherer Datenlage.
export const RANGE_PENALTY = 0.85;    // Bereichsangabe statt Einzelwert
export const ASSUMED_PENALTY = 0.5;   // Halb/Ganz nur geschätzt

// Welche Achsen dürfen von `from` nach `to` übertragen werden?
// Gleiche Kategorie → alle. Sonst laut Tabelle, sonst keine.
// Beide Schreibrichtungen prüfen: Die Beziehung ist symmetrisch, und ein
// sortierter Schlüssel wäre eine stille Falle (die Tabelle oben ist nach
// Lesbarkeit geordnet, nicht alphabetisch).
export function transferableAxes(from, to) {
  if (from === to) return null; // null = keine Einschränkung
  return RELATED_AXES[`${from}|${to}`] ?? RELATED_AXES[`${to}|${from}`] ?? [];
}

// Grobe Dehnbarkeit eines Materials, 0 (starr) bis 1 (sehr dehnbar).
// 5 % Elasthan gelten als voller Stretch — mehr kommt bei Oberbekleidung kaum vor.
export function stretchScore(material) {
  const m = String(material ?? '').toLowerCase();
  if (!m) return 0;
  const withPercent = m.match(/(\d+(?:[.,]\d+)?)\s*%\s*(elasthan|elastan|elastane|spandex|lycra|dorlastan)/);
  if (withPercent) {
    return Math.min(1, parseFloat(withPercent[1].replace(',', '.')) / 5);
  }
  if (/(elasthan|elastan|elastane|spandex|lycra|dorlastan)/.test(m)) return 0.6;
  if (/stretch/.test(m)) return 0.5;
  if (/(rippe|ripp|rib\b|jersey|strick|knit)/.test(m)) return 0.3;
  return 0;
}
