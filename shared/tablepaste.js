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

// Größentabellen stehen in Albumtexten oft mitten im übrigen Text, Spalten nur
// durch ein Leerzeichen getrennt („M 110 70 50“). Gesucht wird ein Block aus
// Kopfzeile und mindestens zwei Zeilen gleicher Breite, in denen alles außer
// der ersten Spalte Zahlen sind. Der größte brauchbare Block gewinnt.
const CELL_NUMBER = /^\d{1,3}([.,]\d)?(-\d{1,3}([.,]\d)?)?$/;
const words = (line) => line.split(/\s+/).filter(Boolean);

function usableChart(chart) {
  if (!chart || chart.sizes.length < 2 || !chart.columns.some((c) => c.axis)) return false;
  const cells = chart.values.flat();
  return cells.filter((v) => /\d/.test(String(v))).length / Math.max(cells.length, 1) >= 0.6;
}

export function findTableInText(text, { category } = {}) {
  const lines = String(text ?? '').split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
  let best = null;
  for (let i = 0; i < lines.length; i++) {
    const head = words(lines[i]);
    if (head.length < 2) continue;
    const rows = [];
    for (let j = i + 1; j < lines.length; j++) {
      const cells = words(lines[j]);
      if (cells.length !== head.length || cells.slice(1).some((c) => !CELL_NUMBER.test(c))) break;
      rows.push(cells);
    }
    if (rows.length < 2) continue;
    const chart = parseTableText([head, ...rows].map((r) => r.join('\t')).join('\n'), { category });
    if (usableChart(chart) && (!best || chart.sizes.length > best.sizes.length)) best = chart;
  }
  return best;
}
