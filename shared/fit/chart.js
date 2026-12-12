// Größentabellen im Format v2: Spalten mit Achse, Halb/Ganz-Entscheidung und
// Einheit, plus die Prüfungen, die falsche Werte sichtbar machen.
//
// Gespeichert werden die Rohwerte und die Entscheidungen (Achse, flach/Umfang,
// Einheit). Umgerechnet wird erst beim Lesen. So bleibt jede Entscheidung
// korrigierbar, und eine Korrektur wirkt sofort auf alle Rechnungen.

import { canonicalAxis, axisClassOf, AXIS_CLASS } from './axes.js';
import { parseMeasureValue } from './parse.js';

// Plausible Spannen in cm für Erwachsenen-Kleidung: voller Umfang und flach gemessen.
const KIND_RANGES = {
  brust: { full: [78, 175], flat: [38, 87] },
  bund: { full: [55, 145], flat: [27, 72] },
  huefte: { full: [78, 170], flat: [38, 85] },
  saum: { full: [28, 90], flat: [14, 45] },
  oberschenkel: { full: [42, 95], flat: [21, 48] },
  umfang: { full: [40, 175], flat: [20, 87] },
};

const FLAT_HEADER = /(1\s*\/\s*2|½|halb|flat|flach|breite|width)/;
const FULL_HEADER = /(umfang|circumference|rund\b|around)/;

const inRange = (v, [lo, hi]) => v >= lo && v <= hi;

function median(nums) {
  const s = nums.filter(Number.isFinite).sort((a, b) => a - b);
  if (!s.length) return NaN;
  const mid = Math.floor(s.length / 2);
  return s.length % 2 ? s[mid] : (s[mid - 1] + s[mid]) / 2;
}

function medianStep(nums) {
  const steps = [];
  for (let i = 1; i < nums.length; i++) steps.push(Math.abs(nums[i] - nums[i - 1]));
  return median(steps);
}

// Flach oder Umfang, mit Gewissheit. Nur für Umfangs-Achsen relevant.
export function detectKind(axis, numbers, header = '') {
  if (axisClassOf(axis) !== AXIS_CLASS.UMFANG) return { kind: null, certainty: null };
  const ranges = KIND_RANGES[axis] ?? KIND_RANGES.umfang;
  const nums = (numbers || []).filter(Number.isFinite);
  const m = median(nums);
  if (!Number.isFinite(m)) return { kind: 'umfang', certainty: 'unklar' };

  const h = String(header).toLowerCase();
  const full = inRange(m, ranges.full);
  const flat = inRange(m, ranges.flat);
  const headerFlat = FLAT_HEADER.test(h) && !FULL_HEADER.test(h);
  const headerFull = FULL_HEADER.test(h);

  if (headerFlat) {
    if (flat) return { kind: 'flach', certainty: 'sicher' };
    if (full) return { kind: 'umfang', certainty: 'wahrscheinlich' };
    return { kind: 'flach', certainty: 'unklar' };
  }
  if (headerFull) {
    if (full) return { kind: 'umfang', certainty: 'sicher' };
    if (flat) return { kind: 'flach', certainty: 'wahrscheinlich' };
    return { kind: 'umfang', certainty: 'unklar' };
  }
  if (full && !flat) return { kind: 'umfang', certainty: 'sicher' };
  if (flat && !full) return { kind: 'flach', certainty: 'sicher' };
  if (full && flat) {
    // Beim Bund ist der Überlappungsbereich auch der eines entspannt gemessenen
    // Gummizugs. Die Gradierung hilft dort nicht weiter: lieber fragen.
    if (axis === 'bund') return { kind: 'umfang', certainty: 'unklar' };
    const step = medianStep(nums);
    if (step >= 3.5) return { kind: 'umfang', certainty: 'wahrscheinlich' };
    if (step <= 2.5) return { kind: 'flach', certainty: 'wahrscheinlich' };
  }
  return { kind: 'umfang', certainty: 'unklar' };
}

function firstNumber(label) {
  const m = String(label ?? '').match(/\d+(?:[.,]\d+)?/);
  return m ? parseFloat(m[0].replace(',', '.')) : NaN;
}

export function detectUnit(axis, numbers, header = '', sizes = []) {
  const h = String(header).toLowerCase();
  if (/\bcm\b/.test(h)) return 'cm';
  if (/(inch|zoll|"|\(in\)|\bin\.?$)/.test(h)) return 'inch';
  const nums = (numbers || []).filter(Number.isFinite);
  const m = median(nums);
  if ((axis === 'innensohle' || axis === 'aussenlaenge') && m > 100) return 'mm';
  if (m > 250) return 'mm';
  if (['bund', 'huefte', 'brust'].includes(axis) && nums.length >= 2) {
    const matches = (numbers || []).filter((v, i) => Number.isFinite(v) && Math.abs(v - firstNumber(sizes[i])) <= 0.5).length;
    if (matches / nums.length >= 0.75) return 'inch';
  }
  return 'cm';
}

const toCm = (value, unit, alreadyInch) => {
  if (!Number.isFinite(value)) return value;
  if (unit === 'mm') return value / 10;
  if (unit === 'inch' && !alreadyInch) return value * 2.54;
  return value;
};

function parsedColumn(sizes, values, ci) {
  return sizes.map((_, si) => parseMeasureValue(values?.[si]?.[ci]));
}

function rawNumbers(parsed) {
  return parsed.map((p) => (p ? p.value : NaN));
}

// Ist ein gesetztes Kennzeichen mit den Werten vereinbar?
function kindPlausible(axis, kind, cmNumbers) {
  const ranges = KIND_RANGES[axis] ?? KIND_RANGES.umfang;
  const m = median(cmNumbers);
  if (!Number.isFinite(m)) return true;
  const fullValue = kind === 'flach' ? m * 2 : m;
  return inRange(fullValue, ranges.full);
}

function resolveColumn(col, parsed, sizes, category) {
  const numbers = rawNumbers(parsed);
  const userAxis = col.axisSource === 'user';
  const auto = canonicalAxis(col.name, { category, values: numbers });
  const axis = userAxis ? col.axis ?? null : auto.axis;
  const bodyMeasure = userAxis ? false : auto.bodyMeasure;
  const unit = col.unitSource === 'user' ? col.unit : detectUnit(axis, numbers, col.name, sizes);
  const cm = parsed.map((p) => (p ? toCm(p.value, unit, p.isInch) : NaN));

  let kind = null;
  let kindSource = null;
  if (axisClassOf(axis) === AXIS_CLASS.UMFANG) {
    if (col.kindSource === 'korrigiert') {
      ({ kind, kindSource } = col);
    } else if (col.kindSource === 'user' && (col.kind === 'flach' || col.kind === 'umfang')) {
      if (kindPlausible(axis, col.kind, cm)) {
        kind = col.kind;
        kindSource = 'user';
      } else {
        kind = col.kind === 'flach' ? 'umfang' : 'flach';
        kindSource = 'korrigiert';
      }
    } else {
      const d = detectKind(axis, cm, col.name);
      kind = d.kind;
      kindSource = d.certainty;
    }
  }

  const ignored = userAxis ? Boolean(col.ignored) || axis === null : axis === null;
  return {
    name: String(col.name ?? '').trim(),
    axis,
    axisSource: userAxis ? 'user' : 'auto',
    kind,
    kindSource,
    unit,
    unitSource: col.unitSource === 'user' ? 'user' : 'auto',
    ignored,
    bodyMeasure,
  };
}

function cleanMatrix(values, rows, cols) {
  return Array.from({ length: rows }, (_, si) =>
    Array.from({ length: cols }, (_, ci) => {
      const v = values?.[si]?.[ci];
      return v === null || v === undefined ? '' : String(v).trim();
    }),
  );
}

// Körpermaß-Tabelle: Umfänge fast nur als schmale Bereiche (z. B. 96-104).
export function detectChartType(chart) {
  const cols = chart?.columns ?? [];
  let cells = 0;
  let ranges = 0;
  cols.forEach((col, ci) => {
    if (col.ignored || !['brust', 'bund', 'huefte'].includes(col.axis)) return;
    for (const p of parsedColumn(chart.sizes ?? [], chart.values, ci)) {
      if (!p) continue;
      cells++;
      const span = p.max - p.min;
      if (p.isRange && span >= 3 && span <= 14) ranges++;
    }
  });
  if (cells < 2) return 'kleidung';
  const share = ranges / cells;
  const hasBody = cols.some((c) => c.bodyMeasure);
  return share >= 0.7 || (hasBody && share >= 0.5) ? 'koerper' : 'kleidung';
}

function isLegacy(chart) {
  return Array.isArray(chart?.measurements);
}

export function fromLegacyChart(v1, { category } = {}) {
  const sizes = (v1?.sizes ?? []).map((s) => String(s ?? '').trim());
  const names = v1?.measurements ?? [];
  const columns = names.map((name, ci) => {
    const stored = v1?.measureKinds?.[ci];
    const userKind = stored === 'flach' || stored === 'umfang';
    return { name, kind: userKind ? stored : null, kindSource: userKind ? 'user' : null };
  });
  return normalizeChart({ chartType: null, sizes, columns, values: v1?.values ?? [] }, { category });
}

// Bringt eine Tabelle (Alt- oder v2-Format) in die v2-Form. Idempotent:
// Nutzerentscheidungen bleiben, Automatik wird neu berechnet.
export function normalizeChart(chart, { category } = {}) {
  if (!chart) return null;
  if (isLegacy(chart)) return fromLegacyChart(chart, { category });
  const sizes = (chart.sizes ?? []).map((s) => String(s ?? '').trim());
  const rawCols = chart.columns ?? [];
  const values = cleanMatrix(chart.values, sizes.length, rawCols.length);
  const columns = rawCols.map((col, ci) => resolveColumn(col ?? {}, parsedColumn(sizes, values, ci), sizes, category));
  const draft = { chartType: 'kleidung', sizes, columns, values };
  const chartType = chart.chartTypeSource === 'user' && (chart.chartType === 'koerper' || chart.chartType === 'kleidung')
    ? chart.chartType
    : detectChartType(draft);
  const out = { ...draft, chartType };
  if (chart.chartTypeSource === 'user') out.chartTypeSource = 'user';
  return out;
}

// Liest eine Tabelle in Zentimeter, Umfänge immer als Vollumfang.
export function readChart(chart) {
  const c = isLegacy(chart) ? fromLegacyChart(chart) : chart;
  const out = { sizes: [], axes: {}, chartType: c?.chartType ?? 'kleidung' };
  if (!c || !Array.isArray(c.sizes) || !Array.isArray(c.columns)) return out;
  out.sizes = c.sizes.filter(Boolean);

  c.columns.forEach((col, ci) => {
    if (col.ignored || !col.axis || out.axes[col.axis]) return;
    const factor = col.kind === 'flach' && axisClassOf(col.axis) === AXIS_CLASS.UMFANG ? 2 : 1;
    const perSize = {};
    c.sizes.forEach((size, si) => {
      if (!size) return;
      const p = parseMeasureValue(c.values?.[si]?.[ci]);
      if (!p) return;
      const conv = (v) => toCm(v, col.unit, p.isInch) * factor;
      perSize[size] = {
        value: conv(p.value),
        min: conv(p.min),
        max: conv(p.max),
        isRange: p.isRange,
        unclear: col.kindSource === 'unklar',
      };
    });
    if (Object.keys(perSize).length) out.axes[col.axis] = perSize;
  });
  return out;
}

function columnCm(chart, ci) {
  const col = chart.columns[ci];
  return chart.sizes.map((_, si) => {
    const p = parseMeasureValue(chart.values?.[si]?.[ci]);
    return p ? toCm(p.value, col.unit, p.isInch) : NaN;
  });
}

function sequenceIssues(chart, ci) {
  const issues = [];
  const v = columnCm(chart, ci);
  const name = chart.columns[ci].name;
  const shoe = ['innensohle', 'aussenlaenge'].includes(chart.columns[ci].axis);
  const t = shoe ? 1 : 3;
  const idx = v.map((x, i) => (Number.isFinite(x) ? i : -1)).filter((i) => i >= 0);
  for (let k = 1; k < idx.length - 1; k++) {
    const [a, b, c] = [v[idx[k - 1]], v[idx[k]], v[idx[k + 1]]];
    if ((b - a > t && b - c > t) || (a - b > t && c - b > t)) {
      const size = chart.sizes[idx[k]];
      issues.push({ type: 'outlier', column: ci, size, message: `${name} bei ${size}: Wert passt nicht in die Reihe, bitte prüfen.` });
    }
  }
  for (let k = 1; k < idx.length; k++) {
    if (v[idx[k]] < v[idx[k - 1]] - 0.5) {
      const size = chart.sizes[idx[k]];
      issues.push({ type: 'not-monotonic', column: ci, size, message: `${name} wird bei ${size} kleiner statt größer.` });
    }
  }
  if (idx.length >= 3) {
    const vals = idx.map((i) => v[i]);
    const inner = medianStep(vals.slice(1, -1).length >= 2 ? vals.slice(1, -1) : vals);
    const limit = Math.max(shoe ? 2 : 8, 4 * (Number.isFinite(inner) ? inner : 0));
    const edges = [[0, 1], [vals.length - 1, vals.length - 2]];
    for (const [e, n] of edges) {
      if (Math.abs(vals[e] - vals[n]) > limit) {
        const size = chart.sizes[idx[e]];
        issues.push({ type: 'outlier', column: ci, size, message: `${name} bei ${size}: auffälliger Sprung, bitte prüfen.` });
      }
    }
  }
  return issues;
}

// Alles, was die Rechnung unsicher machen kann, als Liste für die Oberfläche.
export function chartIssues(chart) {
  const c = isLegacy(chart) ? fromLegacyChart(chart) : chart;
  if (!c?.columns) return [];
  const issues = [];
  const anyValue = c.values?.some((row) => row?.some((cell) => parseMeasureValue(cell)));
  if (!c.sizes?.length || !anyValue) {
    issues.push({ type: 'empty', message: 'Die Tabelle enthält noch keine Werte.' });
    return issues;
  }

  const seen = [];
  c.columns.forEach((col, ci) => {
    if (!col.axis && !col.bodyMeasure && col.name) {
      issues.push({ type: 'unknown-column', column: ci, message: `Spalte „${col.name}“ ist keinem Maß zugeordnet.` });
    }
    if (col.kindSource === 'unklar') {
      issues.push({ type: 'kind-unclear', column: ci, message: `Bei „${col.name}“ ist unklar, ob Umfang oder flach gemessen wurde.` });
    }
    if (col.kindSource === 'korrigiert') {
      issues.push({ type: 'kind-impossible', column: ci, message: `„${col.name}“ war falsch als ${col.kind === 'umfang' ? 'flach' : 'Umfang'} markiert und wurde korrigiert.` });
    }
    if (col.ignored || !col.axis) return;
    issues.push(...sequenceIssues(c, ci));
    const seq = columnCm(c, ci);
    if (seq.filter(Number.isFinite).length >= 2) {
      const twin = seen.find((s) => s.seq.length === seq.length && s.seq.every((x, i) => (Number.isFinite(x) ? x === seq[i] : !Number.isFinite(seq[i]))));
      if (twin) {
        issues.push({ type: 'duplicate-column', column: ci, message: `„${col.name}“ hat genau dieselben Werte wie „${twin.name}“. Bitte prüfen, ob eine Spalte doppelt gelesen wurde.` });
      }
      seen.push({ name: col.name, seq });
    }
  });
  return issues;
}
