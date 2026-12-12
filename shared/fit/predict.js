// Das Urteil für ein neues Produkt: pro Größe und Maß die Wahrscheinlichkeit
// für zu eng bis zu weit, eine Empfehlung nach Erwartungsnutzen und eine
// Konfidenz, die nur aus der Datenlage kommt, nie aus einer KI.

import { normalizeChart, readChart, chartIssues } from './chart.js';
import { fitWindows, labelProbs } from './model.js';
import { regionsFor, decisiveRegions, regionAxes, axisRegion, isModeled, REGION_LABELS } from './feedback.js';
import { thresholdsFor, sigmaFor, AXIS_WEIGHT, ENGINE_VERSION } from './config.js';
import { axisClassOf } from './axes.js';
import { noBasis, utilityOf, sizeVerdict, rankSizes, brandMemory } from './scoring.js';
import { predictBodyChart } from './body.js';

export { brandMemory };

const POST_MIN = 1e-5;

function slimWindows(windows) {
  return Object.fromEntries(
    Object.entries(windows).map(([axis, w]) => [axis, {
      axis, ideal: w.ideal, sd: w.sd, lo: w.lo, hi: w.hi, n: w.n, nSame: w.nSame, transferred: w.transferred,
    }]),
  );
}

// Label-Wahrscheinlichkeiten über die ganze Unsicherheit des Ideals.
function axisProbs(window, cell, axis, category) {
  const th = thresholdsFor(axis, category);
  const rangeSd = cell.isRange ? (cell.max - cell.min) / 4 : 0;
  const s = Math.hypot(sigmaFor(axis), rangeSd);
  const out = [0, 0, 0, 0, 0];
  let mass = 0;
  window.grid.forEach((mu, i) => {
    const w = window.post[i];
    if (w < POST_MIN) return;
    const p = labelProbs(cell.value - mu, th, s);
    for (let k = 0; k < 5; k++) out[k] += w * p[k];
    mass += w;
  });
  return out.map((v) => v / mass);
}

// Gummizug-Bünde werden entspannt gemessen und dehnen sich: Das Bundmaß sagt
// dann wenig. Die Tabelle allein verrät das nicht, der Produktname oft schon.
const ELASTIC_HINT = /(sport|mesh|jogger|jogging|sweat|basketball|track|gummi|kordel|drawstring|elastic|elastisch)/i;

export function elasticHint(product) {
  return ELASTIC_HINT.test([product?.name, product?.material, product?.productNote].filter(Boolean).join(' '));
}

// Unklare Achsen (flach, Umfang oder entspannter Gummizug?) werden nicht
// geraten: Ihre Werte können um den Faktor zwei danebenliegen.
function unclearAxes(read) {
  return new Set(Object.entries(read.axes).filter(([, per]) => Object.values(per).some((c) => c.unclear)).map(([a]) => a));
}

function confidenceOf({ category, windows, usableDec }) {
  const wins = usableDec.map((a) => windows[a]);
  const sdD = Math.max(...wins.map((w) => w.sd));
  const nSame = Math.min(...wins.map((w) => w.nSame));
  const region = REGION_LABELS[axisRegion(usableDec[0], category)] ?? 'Leitmaß';
  const sd = String(Math.round(sdD * 10) / 10).replace('.', ',');

  const confidence = sdD <= 1.5 && nSame >= 2 ? 'hoch' : sdD <= 3 ? 'mittel' : 'niedrig';
  if (nSame === 0) {
    return {
      confidence: confidence === 'hoch' ? 'mittel' : confidence,
      confidenceReason: `Noch kein eigenes Teil der Kategorie ${category} mit Rückmeldung zu ${region}, geschätzt aus verwandten Kategorien (±${sd} cm).`,
      tip: `Bewerte ein Teil der Kategorie ${category} an der Stelle ${region}, dann wird die Einschätzung sicherer.`,
    };
  }
  const teile = nSame === 1 ? '1 eigenes Teil' : `${nSame} eigene Teile`;
  return {
    confidence,
    confidenceReason: `${teile} mit Rückmeldung zu ${region}, dein Fenster ist auf ±${sd} cm bekannt.`,
    tip: nSame < 2 ? `Mit einem weiteren bewerteten Teil der Kategorie ${category} wird die Einschätzung sicherer.` : null,
  };
}

export function predictFit({ wardrobe = [], product = {}, prefs = {}, profile = {} } = {}) {
  const category = product.category;
  const base = {
    engineVersion: ENGINE_VERSION,
    category,
    chartType: 'kleidung',
    windows: {},
    brandMemory: brandMemory(wardrobe, product),
    warnings: [],
    sizes: [],
  };
  if (!isModeled(category)) return noBasis(base, `Für ${category || 'diese Kategorie'} gibt es keine Passform-Rechnung.`);

  const chart = normalizeChart(product.chart, { category });
  if (!chart || !chart.sizes.length) return noBasis(base, 'Die Größentabelle ist leer.');
  // Körpermaß-Tabellen nie gegen Kleidungsmaße: eigenes Modell.
  if (chart.chartType === 'koerper') return predictBodyChart({ wardrobe, profile, product });
  base.warnings = chartIssues(chart).map((i) => i.message);

  const read = readChart(chart);
  if (!Object.keys(read.axes).length) return noBasis(base, 'Die Größentabelle enthält keine lesbaren Maße.');

  const windows = fitWindows(wardrobe, category);
  base.windows = slimWindows(windows);
  const decRegions = decisiveRegions(category);
  const decAxes = decRegions.flatMap((r) => regionAxes(r, category)).filter((a) => read.axes[a]);
  if (!decAxes.length) {
    const names = decRegions.map((r) => REGION_LABELS[r]).join(' oder ');
    return noBasis(base, `Die Tabelle enthält kein Leitmaß (${names}) für ${category}.`);
  }
  const unclear = unclearAxes(read);
  const clearDec = decAxes.filter((a) => !unclear.has(a));
  if (!clearDec.length) {
    const col = chart.columns.find((c) => !c.ignored && decAxes.includes(c.axis) && c.kindSource === 'unklar');
    const name = col?.name ?? REGION_LABELS[axisRegion(decAxes[0], category)];
    return noBasis(base, `Bei „${name}“ ist unklar, ob Umfang, flach oder entspannter Gummizug gemessen wurde. Leg das in der Tabelle fest, dann rechnet die Engine.`);
  }
  const usableDec = clearDec.filter((a) => windows[a]);
  if (!usableDec.length) {
    const names = [...new Set(clearDec.map((a) => REGION_LABELS[axisRegion(a, category)]))].join(' oder ');
    return noBasis(base, `Noch keine vergleichbaren Teile mit Rückmeldung zu ${names} in deiner Garderobe.`);
  }

  const lengthPref = regionsFor(category).includes('brust') ? (prefs.lengthPref ?? 'egal') : 'egal';
  const sizes = read.sizes.map((size) => {
    const axes = [];
    for (const [axis, perSize] of Object.entries(read.axes)) {
      const cell = perSize[size];
      const win = windows[axis];
      const region = axisRegion(axis, category);
      if (!cell || !win || !region || unclear.has(axis)) continue;
      // Nebenmaße nur mit eigenen Beobachtungen: ein rein übertragenes Fenster ist
      // zu unscharf, um „zu eng“ oder „zu weit“ zu behaupten.
      if (!usableDec.includes(axis) && win.transferred) continue;
      const probs = axisProbs(win, cell, axis, category);
      axes.push({
        axis,
        region,
        value: cell.value,
        ideal: win.ideal,
        delta: cell.value - win.ideal,
        probs,
        likely: probs.indexOf(Math.max(...probs)) - 2,
        decisive: usableDec.includes(axis),
        transferred: win.transferred,
      });
    }
    axes.sort((a, b) => Number(b.decisive) - Number(a.decisive));
    const decisive = axes.filter((a) => a.decisive);
    if (!decisive.length) return { size, utility: null, verdict: null, axes };
    let u = 0;
    let wsum = 0;
    for (const a of axes) {
      const w = a.decisive ? AXIS_WEIGHT.decisive : (AXIS_WEIGHT[axisClassOf(a.axis)] ?? 1);
      u += w * utilityOf(a.region, a.probs, lengthPref);
      wsum += w;
    }
    return { size, utility: u / wsum, verdict: sizeVerdict(decisive), axes };
  });

  const { recommended, alternative } = rankSizes(sizes);
  if (!recommended) return noBasis({ ...base, sizes }, 'Für keine Größe ist das Leitmaß angegeben.');

  const conf = confidenceOf({ category, windows, usableDec });
  if (usableDec.includes('bund') && elasticHint(product)) {
    base.warnings = [...base.warnings, 'Vermutlich Gummizug: Das Bundmaß ist dann entspannt gemessen und dehnt sich. Prüf die Hüfte und die Länge mit.'];
    if (conf.confidence === 'hoch') conf.confidence = 'mittel';
  }

  return {
    ...base,
    sizes,
    hasBasis: true,
    reason: null,
    recommended,
    alternative,
    ...conf,
  };
}
