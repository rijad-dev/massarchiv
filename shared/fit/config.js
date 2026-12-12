// Alle Zahlen des Komfortfenster-Modells an einer Stelle. Das sind die Werte,
// die man nach einem Backtest nachjustiert, ohne den Algorithmus anzufassen.

import { axisClassOf, AXIS_CLASS } from './axes.js';

export const ENGINE_VERSION = '2.0.0';

// Grenzen auf d = Maß des Teils − Ideal (cm), in dieser Reihenfolge:
// zu eng | etwas eng | passt | etwas weit | zu weit (bei Längen: kurz/lang).
//
// Per Backtest kalibriert (npm run backtest): Die wahrgenommene Toleranz am
// Bund ist breiter als eine halbe Konfektionsstufe, die Hüfte schwankt stark
// mit dem Schnitt, und Pullis/Jacken werden nach oben weiter getragen als
// Shirts (eigene Brust-Schwellen weiter unten).
export const THRESHOLDS = {
  brust: [-6, -3, 3.5, 9],
  bund: [-5, -2.5, 2.5, 6],
  huefte: [-9, -4, 5, 10],
  oberschenkel: [-6, -2.5, 4, 8],
  saum: [-5, -2, 3, 7],
  umfang: [-6, -2.5, 3, 8],
  schulterbreite: [-3.5, -1.5, 2.5, 5],
  laenge: [-5, -2, 2, 5],
  aermellaenge: [-5, -2, 2, 5],
  beininnenlaenge: [-5, -2, 3, 6],
  leibhoehe: [-3, -1.5, 1.5, 3],
  innensohle: [-1, -0.3, 0.7, 1.5],
  aussenlaenge: [-1, -0.3, 0.7, 1.5],
};

const CLASS_DEFAULT = {
  [AXIS_CLASS.UMFANG]: THRESHOLDS.umfang,
  [AXIS_CLASS.BREITE]: THRESHOLDS.schulterbreite,
  [AXIS_CLASS.LAENGE]: THRESHOLDS.laenge,
};

// Oberbekleidung zum Drüberziehen hat nach oben mehr Spielraum.
const CATEGORY_THRESHOLDS = {
  'Hoodie / Pullover': { brust: [-7, -3, 5, 12] },
  'Jacke': { brust: [-7, -3, 5, 12] },
};

export function thresholdsFor(axis, category) {
  return CATEGORY_THRESHOLDS[category]?.[axis] ?? THRESHOLDS[axis] ?? CLASS_DEFAULT[axisClassOf(axis)] ?? THRESHOLDS.umfang;
}

// Wahrnehmungs- und Messrauschen. Schuhe werden feiner unterschieden.
export const SIGMA = 1.5;
export const SHOE_SIGMA = 0.4;
export function sigmaFor(axis) {
  return axis === 'innensohle' || axis === 'aussenlaenge' ? SHOE_SIGMA : SIGMA;
}

// Robustheit: Anteil an Beobachtungen, die schlicht falsch sein können
// (Lesefehler, Verwechslung). Begrenzt den Einfluss eines Ausreißers.
export const CONTAMINATION = 0.05;

// Übertragung zwischen verwandten Kategorien: Ideal(to) ≈ Ideal(from) + delta.
// Schultern und Längen werden bewusst nicht übertragen (Schnitte sind dort
// nicht vergleichbar), die Hüfte zwischen Shorts und Jeans nur sehr unscharf.
// Die Unsicherheit der Shirt↔Pulli-Versätze ist groß: Wie weit jemand Pullis
// trägt, ist sehr persönlich. Mit genug eigenen Daten lernt das Modell den
// tatsächlichen Versatz selbst (siehe model.js, learnedOffset).
const OFFSET_TABLE = [
  ['brust', 'T-Shirt', 'Longsleeve', 2, 4],
  ['brust', 'T-Shirt', 'Hoodie / Pullover', 12, 8],
  ['brust', 'T-Shirt', 'Jacke', 16, 9],
  ['brust', 'Longsleeve', 'Hoodie / Pullover', 10, 8],
  ['brust', 'Longsleeve', 'Jacke', 14, 9],
  ['brust', 'Hoodie / Pullover', 'Jacke', 4, 6],
  ['bund', 'Shorts', 'Hose / Jeans', 0, 2],
  ['huefte', 'Shorts', 'Hose / Jeans', 0, 10],
  ['oberschenkel', 'Shorts', 'Hose / Jeans', 0, 10],
];

export function offsetPrior(axis, from, to) {
  for (const [a, f, t, delta, sd] of OFFSET_TABLE) {
    if (a !== axis) continue;
    if (f === from && t === to) return { delta, sd };
    if (f === to && t === from) return { delta: delta === 0 ? 0 : -delta, sd };
  }
  return null;
}

export const TRANSFER_WEIGHT = 0.7;
export const LEGACY_WEIGHT = 0.6;
export const BASE_PRIOR_SD = 12;
export const GRID_STEP = 0.25;
export const GRID_PAD = 25;
// Ab so vielen eigenen Beobachtungen je Seite wird ein Versatz gelernt.
export const MIN_OBS_FOR_OFFSET = 2;

// Nutzen eines Labels (Index 0..4 = −2..+2) bei der Größenwahl.
export const UTILITY = {
  umfang: [-0.6, 0.3, 1, 0.65, 0],
  laenge: {
    egal: [0, 0.5, 1, 0.5, 0],
    kuerzer: [0, 0.7, 1, 0.3, -0.2],
    laenger: [-0.2, 0.3, 1, 0.7, 0],
  },
};

export const AXIS_WEIGHT = { decisive: 3, [AXIS_CLASS.UMFANG]: 1.5, [AXIS_CLASS.BREITE]: 1, [AXIS_CLASS.LAENGE]: 1 };
