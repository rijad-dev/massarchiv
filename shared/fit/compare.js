// Vergleichen: ein Teil in einer Größe gegen ein Teil aus der Garderobe in
// der Größe, die man besitzt. Rechnet nur mit den Tabellen, Maß für Maß:
// „an der Brust 2 cm schmaler, insgesamt 5 cm kürzer“. Keine KI.
//
// readChart liefert Umfänge immer als vollen Umfang. Angezeigt wird ein
// Umfang so, wie die Tabelle des neuen Teils ihn angibt (flach oder rundum),
// der andere Wert steht als alt dabei.

import { normalizeChart, readChart } from './chart.js';
import { axisClassOf, axisLabel, AXIS_CLASS } from './axes.js';
import { axisRegion, decisiveRegions, regionAxes } from './feedback.js';

// Unterschiede darunter gelten als gleich (Messtoleranz der Tabellen).
export const SAME_CM = 1;

const ORDER = ['brust', 'laenge', 'schulterbreite', 'aermellaenge', 'bund', 'huefte', 'oberschenkel', 'leibhoehe', 'beininnenlaenge', 'saum', 'innensohle', 'aussenlaenge', 'umfang'];

const PHRASES = {
  brust: 'an der Brust',
  laenge: 'insgesamt',
  schulterbreite: 'an den Schultern',
  aermellaenge: 'an den Ärmeln',
  bund: 'am Bund',
  huefte: 'an der Hüfte',
  oberschenkel: 'am Oberschenkel',
  leibhoehe: 'in der Leibhöhe',
  beininnenlaenge: 'im Innenbein',
  saum: 'am Saum',
  innensohle: 'in der Sohle',
  aussenlaenge: 'außen',
  umfang: 'im Umfang',
};

const round1 = (n) => Math.round(n * 10) / 10;
const num = (n) => String(round1(Math.abs(n))).replace('.', ',');

function words(axis) {
  const cls = axisClassOf(axis);
  if (cls === AXIS_CLASS.LAENGE) return ['kürzer', 'länger'];
  if (cls === AXIS_CLASS.BREITE) return ['schmaler', 'breiter'];
  return axis === 'brust' ? ['schmaler', 'weiter'] : ['enger', 'weiter'];
}

// Tabelle eines Teils lesen: normalisiert, in cm, mit den Spalten.
function readItem(item) {
  if (!item?.chart) return null;
  const chart = normalizeChart(item.chart, { category: item.category });
  if (!chart?.sizes?.length) return null;
  return { chart, read: readChart(chart) };
}

const usable = (cell) => cell && Number.isFinite(cell.value) && !cell.unclear;

// Leitmaß der Kategorie zuerst, dann eine feste, lesbare Reihenfolge.
function axisOrder(category) {
  const lead = decisiveRegions(category).flatMap((r) => regionAxes(r, category));
  return [...lead, ...ORDER.filter((a) => !lead.includes(a))];
}

export function compareMeasures({ product, size, reference }) {
  const refSize = reference?.ownedSize ?? null;
  const base = { rows: [], size, refSize, reason: null };
  const a = readItem(product);
  if (!a) return { ...base, reason: 'Für dieses Teil gibt es noch keine Größentabelle.' };
  if (!a.read.sizes.includes(size)) return { ...base, reason: `Die Größe ${size || '(keine)'} steht nicht in der Tabelle.` };
  const b = readItem(reference);
  if (!b || !refSize || !b.read.sizes.includes(refSize)) return { ...base, reason: 'Beim Vergleichsteil fehlen Tabelle oder deine Größe.' };

  const rows = [];
  for (const axis of axisOrder(product.category)) {
    const ca = a.read.axes[axis]?.[size];
    const cb = b.read.axes[axis]?.[refSize];
    if (!usable(ca) || !usable(cb)) continue;
    const full = round1(ca.value - cb.value);
    const isUmfang = axisClassOf(axis) === AXIS_CLASS.UMFANG;
    const col = a.chart.columns.find((c) => c.axis === axis && !c.ignored);
    const flat = isUmfang && col?.kind === 'flach';
    const factor = flat ? 0.5 : 1;
    const delta = round1(full * factor);
    const same = Math.abs(delta) < SAME_CM;
    const [less, more] = words(axis);
    const region = axisRegion(axis, reference.category);
    const refFit = region ? (reference.feedback?.[region] ?? null) : null;
    rows.push({
      axis,
      label: axisLabel(axis),
      basis: isUmfang ? (flat ? 'flach' : 'umfang') : null,
      a: round1(ca.value * factor),
      b: round1(cb.value * factor),
      delta,
      same,
      word: same ? 'gleich' : delta < 0 ? less : more,
      alt: isUmfang ? { basis: flat ? 'umfang' : 'flach', delta: round1(flat ? full : full / 2) } : null,
      refFit: Number.isInteger(refFit) ? refFit : null,
    });
  }
  if (!rows.length) return { ...base, reason: 'Die beiden Tabellen haben keine gemeinsamen Maße.' };
  return { ...base, rows };
}

const joinDe = (parts) => (parts.length < 2 ? parts.join('') : `${parts.slice(0, -1).join(', ')} und ${parts.at(-1)}`);

export function compareSentence(result, { refName, subject = 'das neue Teil' } = {}) {
  if (!result?.rows?.length) return result?.reason ?? '';
  const ref = `Gegenüber „${refName || 'deinem Teil'}“ in ${result.refSize}`;
  const notable = result.rows.filter((r) => !r.same).slice(0, 3);
  if (!notable.length) return `${ref} sind alle vergleichbaren Maße in ${result.size} fast gleich (weniger als ${SAME_CM} cm Unterschied).`;
  const parts = notable.map((r) => `${PHRASES[r.axis] ?? `bei ${r.label}`} ${num(r.delta)} cm ${r.word}`);
  return `${ref} ist ${subject} in ${result.size} ${joinDe(parts)}.`;
}

// Garderobenteile, mit denen sich ein Teil vergleichen lässt: mit Tabelle,
// eigener Größe und mindestens einem gemeinsamen Maß. Gleiche Kategorie
// zuerst, dann mehr gemeinsame Maße, dann neuere Teile.
export function comparableGarments(product, wardrobe = []) {
  const a = readItem(product);
  if (!a) return [];
  const own = new Set(Object.entries(a.read.axes).filter(([, per]) => Object.values(per).some(usable)).map(([axis]) => axis));
  return wardrobe
    .filter((g) => g && g.id !== product.id && g.ownedSize)
    .map((g) => {
      const b = readItem(g);
      const shared = b ? [...own].filter((axis) => usable(b.read.axes[axis]?.[g.ownedSize])).length : 0;
      return { garment: g, shared, sameCategory: g.category === product.category };
    })
    .filter((x) => x.shared > 0)
    .sort((x, y) => Number(y.sameCategory) - Number(x.sameCategory)
      || y.shared - x.shared
      || String(y.garment.createdAt ?? '').localeCompare(String(x.garment.createdAt ?? '')));
}
