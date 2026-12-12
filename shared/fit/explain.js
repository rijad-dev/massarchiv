// Das Urteil in Worten. Deterministisch: dieselben Zahlen ergeben denselben
// Text, ohne KI. Deutsche Zahlen mit Komma, keine Gedankenstriche.

import { REGION_LABELS, valueLabel } from './feedback.js';

const VERDICT_WORDS = { passt: 'Passt', knapp: 'Knapp', 'passt-nicht': 'Passt nicht' };

export function formatCm(n) {
  if (!Number.isFinite(n)) return '';
  return String(Math.round(n * 10) / 10).replace('.', ',');
}

export function verdictWord(verdict) {
  return VERDICT_WORDS[verdict] ?? 'Offen';
}

function axisLine(a) {
  const region = REGION_LABELS[a.region] ?? a.region;
  const label = valueLabel(a.region, a.likely);
  if (a.body) {
    return `${region} ${formatCm(a.min)} bis ${formatCm(a.max)} cm: ${label}, dein Körpermaß ${formatCm(a.ideal)} cm.`;
  }
  const dist = Math.abs(a.delta) < 0.25
    ? 'genau auf deinem Ideal'
    : `${formatCm(Math.abs(a.delta))} cm ${a.delta > 0 ? 'über' : 'unter'} deinem Ideal von ${formatCm(a.ideal)} cm`;
  return `${region} ${formatCm(a.value)} cm: ${label}, ${dist}.`;
}

export function explainVerdict(verdict) {
  if (!verdict?.hasBasis) {
    return { headline: 'Keine Einschätzung', lines: [verdict?.reason ?? 'Keine Einschätzung möglich.'], between: null };
  }
  const rec = verdict.sizes.find((s) => s.size === verdict.recommended);
  const headline = `${verdict.recommended} · ${verdictWord(rec?.verdict)}`;
  const lines = (rec?.axes ?? []).map(axisLine);

  let between = null;
  if (verdict.alternative) {
    const order = verdict.sizes.map((s) => s.size);
    const [a, b] = [verdict.recommended, verdict.alternative].sort((x, y) => order.indexOf(x) - order.indexOf(y));
    const da = verdict.sizes.find((s) => s.size === a)?.axes.find((x) => x.decisive);
    const db = verdict.sizes.find((s) => s.size === b)?.axes.find((x) => x.decisive);
    if (da && db) {
      const region = REGION_LABELS[da.region] ?? da.region;
      between = `Zwischen ${a} und ${b}. ${region} bei ${a}: ${valueLabel(da.region, da.likely)}, bei ${b}: ${valueLabel(db.region, db.likely)}.`;
    }
  }
  return { headline, lines, between };
}
