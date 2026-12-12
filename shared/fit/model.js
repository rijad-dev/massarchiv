// Das Komfortfenster-Modell. Pro Kategorie und Achse wird ein Ideal μ
// geschätzt: Was müsste ein Teil messen, damit es so sitzt, wie du es willst?
//
// Jede Rückmeldung ist ein ordinaler Hinweis: „etwas eng bei 104 cm“ heißt,
// 104 liegt knapp unter deinem Fenster. Die Schätzung läuft über ein feines
// Gitter möglicher Ideale (Bayes, weiche Probit-Grenzen). Kein Training, kein
// Zufall: dieselben Daten ergeben immer dasselbe Ergebnis.

import { normalizeChart, readChart } from './chart.js';
import { matchOwnedSize } from './parse.js';
import { regionsFor, regionAxes, isModeled, decisiveRegions, legacyFitToValue } from './feedback.js';
import {
  thresholdsFor,
  sigmaFor,
  CONTAMINATION,
  offsetPrior,
  TRANSFER_WEIGHT,
  LEGACY_WEIGHT,
  BASE_PRIOR_SD,
  GRID_STEP,
  GRID_PAD,
  MIN_OBS_FOR_OFFSET,
} from './config.js';
import { findDuplicates } from './duplicates.js';

// Fehlerfunktion nach Abramowitz/Stegun 7.1.26 (Fehler < 1,5e-7).
function erf(x) {
  const t = 1 / (1 + 0.3275911 * Math.abs(x));
  const y = 1 - (((((1.061405429 * t - 1.453152027) * t) + 1.421413741) * t - 0.284496736) * t + 0.254829592) * t * Math.exp(-x * x);
  return x >= 0 ? y : -y;
}

export function normalCdf(z) {
  return 0.5 * (1 + erf(z / Math.SQRT2));
}

const cdfAt = (bound, d, sigma) => {
  if (bound === Infinity) return 1;
  if (bound === -Infinity) return 0;
  return normalCdf((bound - d) / sigma);
};

// Wahrscheinlichkeit eines Labels (−2..+2), wenn das Teil d cm vom Ideal abweicht.
export function labelProb(d, th, sigma, label) {
  const b = [-Infinity, th[0], th[1], th[2], th[3], Infinity];
  const i = label + 2;
  return Math.max(0, cdfAt(b[i + 1], d, sigma) - cdfAt(b[i], d, sigma));
}

export function labelProbs(d, th, sigma) {
  return [-2, -1, 0, 1, 2].map((l) => labelProb(d, th, sigma, l));
}

function median(nums) {
  const s = [...nums].sort((a, b) => a - b);
  const mid = Math.floor(s.length / 2);
  return s.length % 2 ? s[mid] : (s[mid - 1] + s[mid]) / 2;
}

// Bestätigte Rückmeldung pro Region, sonst die alte Gesamt-Passform für die
// entscheidenden Regionen, schwächer gewichtet.
function garmentFeedback(g) {
  if (g.feedback && typeof g.feedback === 'object') {
    const values = {};
    for (const [region, v] of Object.entries(g.feedback)) {
      if (Number.isInteger(v) && Math.abs(v) <= 2) values[region] = v;
    }
    if (Object.keys(values).length) return { values, weight: 1 };
  }
  const v = legacyFitToValue(g.fit);
  if (v === null) return { values: {}, weight: 0 };
  return { values: Object.fromEntries(decisiveRegions(g.category).map((r) => [r, v])), weight: LEGACY_WEIGHT };
}

export function buildObservations(wardrobe) {
  const list = Array.isArray(wardrobe) ? wardrobe : [];
  const dups = findDuplicates(list);
  const obs = [];
  for (const g of list) {
    if (!g || dups.has(g.id) || !isModeled(g.category)) continue;
    const chart = normalizeChart(g.chart, { category: g.category });
    if (!chart || chart.chartType !== 'kleidung') continue;
    const size = matchOwnedSize(g.ownedSize, chart.sizes);
    if (!size) continue;
    const { values, weight } = garmentFeedback(g);
    if (!weight) continue;
    const read = readChart(chart);
    for (const region of regionsFor(g.category)) {
      const label = values[region];
      if (!Number.isInteger(label)) continue;
      for (const axis of regionAxes(region, g.category)) {
        const cell = read.axes[axis]?.[size];
        // Unklar heißt: Der Wert kann um den Faktor zwei danebenliegen (flach
        // oder Umfang, entspannter Gummizug). Er zählt erst, wenn die Spalte
        // geklärt ist.
        if (!cell || cell.unclear) continue;
        const rangeSd = cell.isRange ? (cell.max - cell.min) / 4 : 0;
        obs.push({
          garmentId: g.id,
          category: g.category,
          brand: g.brand ?? '',
          axis,
          x: cell.value,
          label,
          weight,
          extraSd: rangeSd,
          elastic: axis === 'bund' && g.flags?.elasticWaist === true,
        });
      }
    }
  }
  return obs;
}

// Quantil einer diskreten Verteilung auf dem Gitter.
function quantile(grid, post, q) {
  let acc = 0;
  for (let i = 0; i < grid.length; i++) {
    acc += post[i];
    if (acc >= q) return grid[i];
  }
  return grid[grid.length - 1];
}

// Bayes-Schätzung des Ideals auf einem Gitter.
//
// Punktschätzung ist der Median der Verteilung, nicht der Mittelwert: Eine
// schwache Nebenkuppe (z. B. aus unscharf übertragenen Werten einer anderen
// Kategorie) zieht den Mittelwert, den Median kaum. Die Grundannahme sitzt auf
// den eigenen Beobachtungen der Kategorie, nicht auf übertragenen.
export function estimateIdeal(observations, { axis, category, prior } = {}) {
  const obs = (observations || []).filter((o) => Number.isFinite(o.x) && Number.isInteger(o.label));
  if (!obs.length) return null;
  const th = thresholdsFor(axis, category);
  const sigma = sigmaFor(axis);
  const xs = obs.map((o) => o.x);
  const ownXs = obs.filter((o) => !o.transferred).map((o) => o.x);
  const lo = Math.floor((Math.min(...xs) - GRID_PAD) / GRID_STEP) * GRID_STEP;
  const hi = Math.ceil((Math.max(...xs) + GRID_PAD) / GRID_STEP) * GRID_STEP;
  const p0 = prior ?? { mean: median(ownXs.length ? ownXs : xs), sd: BASE_PRIOR_SD };

  const grid = [];
  const logp = [];
  const steps = Math.round((hi - lo) / GRID_STEP);
  for (let k = 0; k <= steps; k++) {
    const mu = lo + k * GRID_STEP;
    let lp = -((mu - p0.mean) ** 2) / (2 * p0.sd ** 2);
    for (const o of obs) {
      const p = labelProb(o.x - mu, th, Math.hypot(sigma, o.extraSd ?? 0), o.label);
      lp += (o.weight ?? 1) * Math.log((1 - CONTAMINATION) * p + CONTAMINATION / 5);
    }
    grid.push(mu);
    logp.push(lp);
  }
  const max = Math.max(...logp);
  const w = logp.map((l) => Math.exp(l - max));
  const z = w.reduce((a, b) => a + b, 0);
  const post = w.map((v) => v / z);
  const mean = grid.reduce((a, m, i) => a + m * post[i], 0);
  const ideal = quantile(grid, post, 0.5);
  // Robuste Streuung: halbe Breite des 68-%-Bereichs.
  const sd = (quantile(grid, post, 0.84) - quantile(grid, post, 0.16)) / 2;
  return { ideal, mean, sd, n: obs.length, grid, post };
}

// Versatz zwischen zwei Kategorien: aus den Daten gelernt, sobald beide Seiten
// genug eigene Beobachtungen haben, Richtung Vorannahme geschrumpft.
function learnedOffset(axis, own, theirs, prior, category, from) {
  if (own.length < MIN_OBS_FOR_OFFSET || theirs.length < MIN_OBS_FOR_OFFSET) return prior;
  const a = estimateIdeal(own, { axis, category });
  const b = estimateIdeal(theirs, { axis, category: from });
  const w0 = 1 / prior.sd ** 2;
  const w1 = 1 / (a.sd ** 2 + b.sd ** 2);
  return { delta: (prior.delta * w0 + (a.ideal - b.ideal) * w1) / (w0 + w1), sd: Math.sqrt(1 / (w0 + w1)) };
}

// Komfortfenster aller Achsen einer Kategorie.
export function fitWindows(wardrobe, category, { observations } = {}) {
  const obs = observations ?? buildObservations(wardrobe);
  const axes = [...new Set(regionsFor(category).flatMap((r) => regionAxes(r, category)))];
  const windows = {};
  for (const axis of axes) {
    const rigid = (o) => !(axis === 'bund' && o.elastic);
    const own = obs.filter((o) => o.category === category && o.axis === axis && rigid(o));
    const transferred = [];
    const related = [...new Set(obs.filter((o) => o.category !== category && o.axis === axis).map((o) => o.category))];
    for (const r of related) {
      const prior = offsetPrior(axis, r, category);
      if (!prior) continue;
      const theirs = obs.filter((o) => o.category === r && o.axis === axis && rigid(o));
      if (!theirs.length) continue;
      const { delta, sd } = learnedOffset(axis, own, theirs, prior, category, r);
      for (const o of theirs) {
        transferred.push({
          ...o,
          x: o.x + delta,
          extraSd: Math.hypot(o.extraSd ?? 0, Math.max(sd, 2)),
          weight: (o.weight ?? 1) * TRANSFER_WEIGHT,
          transferred: true,
        });
      }
    }
    const all = [...own, ...transferred];
    if (!all.length) continue;
    const est = estimateIdeal(all, { axis, category });
    const th = thresholdsFor(axis, category);
    windows[axis] = {
      axis,
      ideal: est.ideal,
      sd: est.sd,
      n: all.length,
      nSame: own.length,
      transferred: own.length === 0,
      grid: est.grid,
      post: est.post,
      lo: est.ideal + th[1],
      hi: est.ideal + th[2],
    };
  }
  return windows;
}
