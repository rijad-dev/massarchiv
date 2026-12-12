// Eine aus dem Shop kopierte Größentabelle als Text einlesen, ganz ohne KI.
// Versteht Tabs (Kopieren aus HTML-Tabellen), Semikolon- und Komma-CSV sowie
// mehrere Leerzeichen, und dreht quer liegende Tabellen (Größen als Spalten).

import { canonicalAxis } from './fit/axes.js';
import { normalizeChart } from './fit/chart.js';
import { parseMeasureValue } from './fit/parse.js';

const SIZE_LIKE = /^(\d{1,3}([.,]5)?|x{0,4}[sl]|m|\dx[sl]|one\s*size|os|w?\d{2}(\/\d{2})?|[a-z]{1,4}-\d{2})$/i;

function splitter(lines) {
  if (lines.some((l) => l.includes('\t'))) return (l) => l.split('\t');
  if (lines.some((l) => l.includes(';'))) return (l) => l.split(';');
  if (lines.every((l) => l.includes(','))) return (l) => l.split(',');
  return (l) => l.split(/\s{2,}/);
}

export function parseTableText(text, { category } = {}) {
  const lines = String(text ?? '').split(/\r?\n/).map((l) => l.trimEnd()).filter((l) => l.trim());
  if (lines.length < 2) return null;
  const split = splitter(lines);
  const rows = lines.map((l) => split(l).map((c) => c.trim()));
  const width = Math.max(...rows.map((r) => r.length));
  if (width < 2) return null;

  const header = rows[0];
  const body = rows.slice(1);
  const headerSizes = header.slice(1).filter(Boolean);
  const firstColAxes = body.map((r) => canonicalAxis(r[0], { category }).axis).filter(Boolean);
  const transposed = headerSizes.length >= 2
    && headerSizes.every((h) => SIZE_LIKE.test(h))
    && firstColAxes.length >= Math.ceil(body.length / 2);

  let sizes;
  let names;
  let values;
  if (transposed) {
    sizes = headerSizes;
    names = body.map((r) => r[0]);
    values = sizes.map((_, si) => names.map((__, mi) => body[mi][si + 1] ?? ''));
  } else {
    names = header.slice(1);
    sizes = body.map((r) => r[0]);
    values = body.map((r) => names.map((_, mi) => r[mi + 1] ?? ''));
  }
  if (!sizes.length || !names.length) return null;
  if (!values.some((row) => row.some((v) => parseMeasureValue(v)))) return null;
  return normalizeChart({ sizes, columns: names.map((name) => ({ name })), values }, { category });
}
