// Kleine Formatierer für Oberflächentexte (deutsch, ohne Gedankenstriche).

export const uid = () => Math.random().toString(36).slice(2, 10);

export function cm(n) {
  if (!Number.isFinite(n)) return '';
  return `${String(Math.round(n * 10) / 10).replace('.', ',')} cm`;
}

export function signedCm(n) {
  if (!Number.isFinite(n)) return '';
  const v = Math.round(n * 10) / 10;
  return `${v > 0 ? '+' : ''}${String(v).replace('.', ',')}`;
}

export function shortDate(iso) {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  return d.toLocaleDateString('de-DE', { day: '2-digit', month: '2-digit', year: 'numeric' });
}

// Geldbeträge: Yuan mit Tausenderpunkt und bis zu zwei Nachkommastellen,
// Euro als Währung („31,85 €“).
const YUAN = new Intl.NumberFormat('de-DE', { maximumFractionDigits: 2 });
const EURO = new Intl.NumberFormat('de-DE', { style: 'currency', currency: 'EUR' });

export function formatYuan(n) {
  return Number.isFinite(n) ? `¥${YUAN.format(n)}` : '';
}

export function formatEuro(n) {
  return Number.isFinite(n) ? EURO.format(n) : '';
}

// Ganze Zahlen mit Tausenderpunkt: 1.024
const COUNT = new Intl.NumberFormat('de-DE');
export const formatCount = (n) => (Number.isFinite(n) ? COUNT.format(n) : '');

export function plural(n, one, many) {
  return `${n} ${n === 1 ? one : many}`;
}

export function garmentTitle(g) {
  return [g?.brand, g?.name].filter(Boolean).join(' ') || 'Ohne Namen';
}

export function hostOf(url) {
  try {
    return new URL(url).hostname.replace(/^www\./, '');
  } catch {
    return url;
  }
}

// „gerade eben“, „vor 12 Min.“, „vor 3 Std.“, „vor 2 Tagen“
export function ago(iso, now = Date.now()) {
  const t = Date.parse(iso);
  if (!Number.isFinite(t)) return '';
  const min = Math.max(0, Math.round((now - t) / 60_000));
  if (min < 1) return 'gerade eben';
  if (min < 60) return `vor ${min} Min.`;
  const h = Math.round(min / 60);
  if (h < 24) return `vor ${h} Std.`;
  const d = Math.round(h / 24);
  return `vor ${d} ${d === 1 ? 'Tag' : 'Tagen'}`;
}

export function clockTime(ms) {
  return new Date(ms).toLocaleTimeString('de-DE', { hour: '2-digit', minute: '2-digit' });
}
