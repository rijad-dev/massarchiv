// Wunschliste: Status (gewünscht oder aussortiert), Aussortier-Gründe und der
// Stand des einmaligen Auslesens. Einträge ohne Status stammen aus dem
// früheren Verlauf und gelten als Wunsch.

export const WISH_STATUS = ['wunsch', 'aussortiert'];

export const DISMISS_REASONS = {
  'zu-eng': 'Zu eng',
  'zu-weit': 'Zu weit',
  'zu-kurz': 'Zu kurz',
  'zu-lang': 'Zu lang',
  'gefaellt-nicht': 'Gefällt nicht',
};

// laedt: Album wird gelesen · bilder: Fotos werden gespeichert ·
// freistellen: Titelbild bekommt den Hintergrund entfernt · ki: KI liest aus ·
// fertig · ohne-ki: kein Anbieter eingerichtet · fehler
export const IMPORT_STATES = ['laedt', 'bilder', 'freistellen', 'ki', 'fertig', 'ohne-ki', 'fehler'];
const BUSY = new Set(['laedt', 'bilder', 'freistellen', 'ki']);

export function wishStatus(entry) {
  return entry?.status === 'aussortiert' ? 'aussortiert' : 'wunsch';
}

export function isImporting(entry) {
  return BUSY.has(entry?.import?.state);
}

export function dismissEntry(entry, reasons = [], note = '', at = new Date().toISOString()) {
  const valid = [...new Set(reasons)].filter((r) => r in DISMISS_REASONS);
  return { ...entry, status: 'aussortiert', dismissed: { at, reasons: valid, note: String(note ?? '').trim().slice(0, 500) } };
}

export function restoreEntry(entry) {
  return { ...entry, status: 'wunsch', dismissed: null };
}

export function dismissLabel(entry) {
  const first = entry?.dismissed?.reasons?.[0];
  return first ? DISMISS_REASONS[first] : 'Aussortiert';
}
