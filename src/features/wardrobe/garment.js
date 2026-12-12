// Abgeleitete Anzeigewerte eines Teils (rein, ohne React).

import { normalizeChart, readChart } from '../../../shared/fit/chart.js';
import { decisiveRegions, regionAxes, REGION_LABELS, deriveOverallFit } from '../../../shared/fit/feedback.js';
import { fitGroup } from '../../../shared/filter.js';
import { cm } from '../../lib/format.js';

const FIT_SHORT = {
  'Perfekte Passform': 'Passt',
  'Etwas eng': 'Etwas eng',
  'Zu eng': 'Zu eng',
  'Etwas locker': 'Etwas weit',
  'Zu weit': 'Zu weit',
  'Ungetragen / unsicher': 'Offen',
};

export function fitBadge(g) {
  const fit = g?.feedback ? deriveOverallFit(g.feedback, g.category) : g?.fit;
  return { group: fitGroup(g), label: FIT_SHORT[fit] ?? 'Offen' };
}

// Leitmaß an der eigenen Größe, z. B. { label: 'Brust', value: 120, axis: 'brust' }.
export function leadMeasure(g) {
  if (!g?.chart || !g.ownedSize) return null;
  const chart = normalizeChart(g.chart, { category: g.category });
  const read = readChart(chart);
  for (const region of decisiveRegions(g.category)) {
    for (const axis of regionAxes(region, g.category)) {
      const cell = read.axes[axis]?.[g.ownedSize];
      if (cell) return { label: REGION_LABELS[region], value: cell.value, axis };
    }
  }
  return null;
}

export function leadText(g) {
  const lead = leadMeasure(g);
  return lead ? `${lead.label} ${cm(lead.value)}` : '';
}

export function coverImage(g) {
  if (g?.thumbnail) return g.thumbnail;
  const produkt = g?.images?.find((i) => i.kind === 'produkt');
  return produkt?.url ?? g?.images?.[0]?.url ?? null;
}
