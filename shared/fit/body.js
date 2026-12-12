// Körper-Modell für Körpermaß-Tabellen („Brust 96 bis 104 → M“). Solche
// Tabellen beschreiben den Menschen, nicht das Kleidungsstück. Sie werden nie
// gegen Kleidungsmaße gerechnet, sondern gegen dein Körpermaß: aus dem
// Steckbrief (Maßband) oder geschätzt aus Teilen mit Körpermaß-Tabelle.

import { normalizeChart, readChart, chartIssues } from './chart.js';
import { matchOwnedSize, parseMeasureValue } from './parse.js';
import { decisiveRegions, regionAxes, axisRegion, REGION_LABELS } from './feedback.js';
import { normalCdf } from './model.js';
import { ENGINE_VERSION, GRID_STEP, AXIS_WEIGHT } from './config.js';
import { noBasis, utilityOf, sizeVerdict, rankSizes, brandMemory } from './scoring.js';

// Achse → Feld im Steckbrief.
const BODY_FIELDS = { brust: 'brustumfang', bund: 'taillenumfang', huefte: 'hueftumfang' };
const BODY_LABELS = { brust: 'Brustumfang', bund: 'Taillenumfang', huefte: 'Hüftumfang' };
const TAPE_SD = 1.5;
const EDGE_SD = 1.0;
const STEP_OUT = 4;
const PRIOR_SD = 15;
const SPAN = 40;
const CONTAMINATION = 0.03;
const POST_MIN = 1e-5;

const NO_BODY = 'Das ist eine Körpermaß-Tabelle. Trag im Steckbrief einmal Brust, Bund und Hüfte ein (Maßband) oder bewerte ein Teil mit Körpermaß-Tabelle.';

function cellRange(cell) {
  return cell.isRange ? [cell.min, cell.max] : [cell.value - 2, cell.value + 2];
}

// Wahrscheinlichkeit der fünf Labels, wenn der Körper b misst und die Größe
// für den Bereich [min, max] gedacht ist. Körper über dem Bereich = zu eng.
function bodyLabelProbs(b, min, max) {
  const c = (t) => normalCdf((t - b) / EDGE_SD);
  return [
    1 - c(max + STEP_OUT),
    c(max + STEP_OUT) - c(max),
    c(max) - c(min),
    c(min) - c(min - STEP_OUT),
    c(min - STEP_OUT),
  ].map((p) => Math.max(0, p));
}

function median(nums) {
  const s = [...nums].sort((a, b) => a - b);
  const mid = Math.floor(s.length / 2);
  return s.length % 2 ? s[mid] : (s[mid - 1] + s[mid]) / 2;
}

function quantile(grid, post, q) {
  let acc = 0;
  for (let i = 0; i < grid.length; i++) {
    acc += post[i];
    if (acc >= q) return grid[i];
  }
  return grid[grid.length - 1];
}

function bodyObservations(wardrobe, axis) {
  const obs = [];
  for (const g of Array.isArray(wardrobe) ? wardrobe : []) {
    if (!g?.chart) continue;
    const chart = normalizeChart(g.chart, { category: g.category });
    if (chart?.chartType !== 'koerper') continue;
    const size = matchOwnedSize(g.ownedSize, chart.sizes);
    const region = axisRegion(axis, g.category);
    const label = region ? g.feedback?.[region] : undefined;
    if (!size || !Number.isInteger(label)) continue;
    const cell = readChart(chart).axes[axis]?.[size];
    if (!cell) continue;
    const [min, max] = cellRange(cell);
    obs.push({ min, max, label });
  }
  return obs;
}

export function estimateBody(wardrobe, profile) {
  const out = {};
  for (const axis of Object.keys(BODY_FIELDS)) {
    const tape = parseMeasureValue(profile?.[BODY_FIELDS[axis]])?.value ?? null;
    const obs = bodyObservations(wardrobe, axis);
    if (tape === null && !obs.length) continue;
    const center = tape ?? median(obs.map((o) => (o.min + o.max) / 2));
    const prior = tape !== null ? { mean: tape, sd: TAPE_SD } : { mean: center, sd: PRIOR_SD };
    const grid = [];
    const logp = [];
    const steps = Math.round((2 * SPAN) / GRID_STEP);
    for (let k = 0; k <= steps; k++) {
      const b = center - SPAN + k * GRID_STEP;
      let lp = -((b - prior.mean) ** 2) / (2 * prior.sd ** 2);
      for (const o of obs) {
        const p = bodyLabelProbs(b, o.min, o.max)[o.label + 2];
        lp += Math.log((1 - CONTAMINATION) * p + CONTAMINATION / 5);
      }
      grid.push(b);
      logp.push(lp);
    }
    const max = Math.max(...logp);
    const w = logp.map((l) => Math.exp(l - max));
    const z = w.reduce((a, v) => a + v, 0);
    const post = w.map((v) => v / z);
    out[axis] = {
      axis,
      ideal: quantile(grid, post, 0.5),
      sd: (quantile(grid, post, 0.84) - quantile(grid, post, 0.16)) / 2,
      n: obs.length + (tape !== null ? 1 : 0),
      source: tape !== null ? 'massband' : 'garderobe',
      grid,
      post,
    };
  }
  return out;
}

function slimBody(body) {
  return Object.fromEntries(Object.entries(body).map(([axis, b]) => [axis, {
    axis, ideal: b.ideal, sd: b.sd, n: b.n, source: b.source,
  }]));
}

function probsFor(est, min, max) {
  const out = [0, 0, 0, 0, 0];
  let mass = 0;
  est.grid.forEach((b, i) => {
    const w = est.post[i];
    if (w < POST_MIN) return;
    const p = bodyLabelProbs(b, min, max);
    for (let k = 0; k < 5; k++) out[k] += w * p[k];
    mass += w;
  });
  return out.map((v) => v / mass);
}

export function predictBodyChart({ wardrobe = [], profile = {}, product = {} } = {}) {
  const category = product.category;
  const base = {
    engineVersion: ENGINE_VERSION,
    category,
    chartType: 'koerper',
    windows: {},
    body: {},
    brandMemory: brandMemory(wardrobe, product),
    warnings: [],
    sizes: [],
  };
  const chart = normalizeChart(product.chart, { category });
  if (!chart || !chart.sizes.length) return noBasis(base, 'Die Größentabelle ist leer.');
  base.warnings = chartIssues(chart).map((i) => i.message);
  const read = readChart(chart);
  const body = estimateBody(wardrobe, profile);
  base.body = slimBody(body);

  const decAxes = decisiveRegions(category).flatMap((r) => regionAxes(r, category)).filter((a) => BODY_FIELDS[a] && read.axes[a]);
  if (!decAxes.length) return noBasis(base, `Die Körpermaß-Tabelle enthält kein passendes Leitmaß für ${category}.`);
  const usable = decAxes.filter((a) => body[a]);
  if (!usable.length) return noBasis(base, NO_BODY);

  const sizes = read.sizes.map((size) => {
    const axes = [];
    for (const axis of Object.keys(BODY_FIELDS)) {
      const cell = read.axes[axis]?.[size];
      const est = body[axis];
      const region = axisRegion(axis, category);
      if (!cell || !est || !region) continue;
      const [min, max] = cellRange(cell);
      const probs = probsFor(est, min, max);
      axes.push({
        axis,
        region,
        value: (min + max) / 2,
        min,
        max,
        ideal: est.ideal,
        delta: (min + max) / 2 - est.ideal,
        probs,
        likely: probs.indexOf(Math.max(...probs)) - 2,
        decisive: usable.includes(axis),
        transferred: false,
        unclear: false,
        body: true,
      });
    }
    axes.sort((a, b) => Number(b.decisive) - Number(a.decisive));
    const decisive = axes.filter((a) => a.decisive);
    if (!decisive.length) return { size, utility: null, verdict: null, axes };
    let u = 0;
    let wsum = 0;
    for (const a of axes) {
      const w = a.decisive ? AXIS_WEIGHT.decisive : 1;
      u += w * utilityOf(a.region, a.probs, 'egal');
      wsum += w;
    }
    return { size, utility: u / wsum, verdict: sizeVerdict(decisive), axes };
  });

  const { recommended, alternative } = rankSizes(sizes);
  if (!recommended) return noBasis({ ...base, sizes }, 'Für keine Größe ist das Körpermaß angegeben.');

  const ests = usable.map((a) => body[a]);
  const sdMax = Math.max(...ests.map((e) => e.sd));
  const allTape = ests.every((e) => e.source === 'massband');
  const main = body[usable[0]];
  const label = BODY_LABELS[usable[0]] ?? REGION_LABELS[axisRegion(usable[0], category)];
  const num = (n) => String(Math.round(n * 10) / 10).replace('.', ',');
  const confidence = sdMax <= 1.5 && allTape ? 'hoch' : sdMax <= 3 ? 'mittel' : 'niedrig';
  return {
    ...base,
    sizes,
    hasBasis: true,
    reason: null,
    recommended,
    alternative,
    confidence,
    confidenceReason: allTape
      ? `Körpermaß-Tabelle, verglichen mit deinem gemessenen ${label} (${num(main.ideal)} cm).`
      : `Körpermaß-Tabelle, dein ${label} ist aus ${main.n} bewerteten Teilen geschätzt (±${num(sdMax)} cm).`,
    tip: allTape ? null : 'Miss einmal Brust, Bund und Hüfte mit dem Maßband und trag die Werte im Steckbrief ein.',
  };
}
