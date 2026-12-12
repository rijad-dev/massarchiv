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
