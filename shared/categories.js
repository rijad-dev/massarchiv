// Kategorien und leere Größentabellen-Vorlagen (Format v2).

import { normalizeChart } from './fit/chart.js';

export const CATEGORIES = [
  'T-Shirt',
  'Longsleeve',
  'Hoodie / Pullover',
  'Jacke',
  'Hose / Jeans',
  'Shorts',
  'Schuhe',
  'Accessoires',
  'Sonstiges',
];

const TOP_COLUMNS = ['Brustumfang', 'Länge', 'Schulterbreite', 'Ärmellänge'];

const TEMPLATE_COLUMNS = {
  'T-Shirt': ['Brustumfang', 'Länge', 'Schulterbreite'],
  'Longsleeve': TOP_COLUMNS,
  'Hoodie / Pullover': TOP_COLUMNS,
  'Jacke': TOP_COLUMNS,
  'Hose / Jeans': ['Bund', 'Hüfte', 'Oberschenkel', 'Innenbeinlänge'],
  'Shorts': ['Bund', 'Hüfte', 'Oberschenkel', 'Länge'],
  'Schuhe': ['Innensohlenlänge'],
};

const DEFAULT_SIZES = {
  'Schuhe': ['41', '42', '43', '44'],
  'Hose / Jeans': ['30', '32', '34', '36'],
};

// Leere Tabelle für die manuelle Eingabe. Accessoires und Sonstiges brauchen
// keine Tabelle (freie Größe), deshalb null.
export function emptyChart(category) {
  const columns = TEMPLATE_COLUMNS[category];
  if (!columns) return null;
  const sizes = DEFAULT_SIZES[category] ?? ['S', 'M', 'L', 'XL'];
  return normalizeChart(
    { sizes, columns: columns.map((name) => ({ name })), values: sizes.map(() => columns.map(() => '')) },
    { category },
  );
}

// Eine Tabelle ohne einen einzigen eingetragenen Wert ist eine übrig
// gebliebene Vorlage und keine Information.
export function isTemplateChart(chart) {
  if (!chart) return true;
  return !(chart.values ?? []).some((row) => (row ?? []).some((v) => String(v ?? '').trim()));
}
