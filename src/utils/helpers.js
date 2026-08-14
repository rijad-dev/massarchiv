import { parseMeasureValue } from './measurements';

// Zentrale Ollama-Modell-Defaults — einzige Quelle für App-Einstellungen,
// SettingsModal-Fallbacks und LLM-Client (vorher an vier Stellen inkonsistent).
export const DEFAULT_OLLAMA_TEXT_MODEL = 'qwen2.5vl:7b';
export const DEFAULT_OLLAMA_VISION_MODEL = 'qwen2.5vl:7b';

export const CATEGORIES = {
  'Shorts': ['Bund', 'Hüfte', 'Schrittlänge'],
  'Hose / Jeans': ['Bund', 'Hüfte', 'Schrittlänge', 'Beininnenlänge'],
  'T-Shirt': ['Brustumfang', 'Länge', 'Schulterbreite'],
  'Longsleeve': ['Brustumfang', 'Länge', 'Schulterbreite', 'Ärmellänge'],
  'Hoodie / Pullover': ['Brustumfang', 'Länge', 'Schulterbreite', 'Ärmellänge'],
  'Jacke': ['Brustumfang', 'Länge', 'Schulterbreite', 'Ärmellänge'],
  'Schuhe': ['Innensohlenlänge', 'Außenlänge'],
  'Accessoires': ['Breite', 'Länge'],
  'Sonstiges': ['Maß A', 'Maß B', 'Maß C'],
};

export const DEFAULT_SIZES_BY_CATEGORY = {
  'Schuhe': ['41', '42', '43', '44'],
  'Accessoires': ['One Size'],
};

export const FIT_OPTIONS = [
  'Perfekte Passform',
  'Etwas eng',
  'Zu eng',
  'Etwas locker',
  'Zu weit',
  'Ungetragen / unsicher'
];

export const DEFAULT_SIZES = ['S', 'M', 'L', 'XL'];

export function uid() {
  return Math.random().toString(36).slice(2, 10);
}

export function emptyChart(category) {
  const measurements = [...(CATEGORIES[category] || CATEGORIES['Sonstiges'])];
  const sizes = [...(DEFAULT_SIZES_BY_CATEGORY[category] || DEFAULT_SIZES)];
  const values = sizes.map(() => measurements.map(() => ''));
  // measureKinds: je Maß-Spalte 'umfang' | 'flach' | null (= noch nicht
  // entschieden, dann schätzt die Rechnung). Siehe utils/measurements.js.
  const measureKinds = measurements.map(() => null);
  return { measurements, sizes, values, measureKinds };
}

// Case-insensitive Substring-Suche über beliebige Felder (Strings + String-Arrays).
export function matchesQuery(query, ...fields) {
  const q = String(query || '').trim().toLowerCase();
  if (!q) return true;
  return fields.some(f => {
    if (Array.isArray(f)) return f.some(v => String(v ?? '').toLowerCase().includes(q));
    return String(f ?? '').toLowerCase().includes(q);
  });
}

// Zeigt bei einer URL nur den Hostnamen an (kürzer, lesbarer); Fallback = Rohtext.
export function linkLabel(url) {
  try {
    return new URL(url).hostname.replace(/^www\./, '');
  } catch {
    return url;
  }
}

// Ergänzt fehlendes Protokoll, damit target=_blank-Links funktionieren.
export function normalizeUrl(url) {
  const u = String(url || '').trim();
  if (!u) return '';
  return /^https?:\/\//i.test(u) ? u : `https://${u}`;
}

// Löst einen Browser-Download für ein JSON-Objekt aus (Backup-Export).
export function downloadJSON(data, filename) {
  const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}

export function chartToPlain(chart) {
  const rows = {};
  chart.sizes.forEach((s, si) => {
    if (!s || !s.trim()) return;
    const measures = {};
    chart.measurements.forEach((m, mi) => {
      const raw = chart.values[si] ? chart.values[si][mi] : '';
      const v = typeof raw === 'string' ? raw.trim() : raw;
      if (v === '' || v === undefined || v === null) return;
      // Einzelwerte als Zahl — parseMeasureValue versteht dabei auch "82,5",
      // "82 cm" und Zoll, die die frühere Number()-Prüfung noch verworfen hat.
      // Bereichsangaben wie "96-101" bleiben bewusst als String erhalten, damit
      // die KI die Spanne sieht statt einer Mitte, die so nirgends steht.
      const parsed = parseMeasureValue(v);
      measures[m] = parsed && !parsed.isRange ? parsed.value : v;
    });
    rows[s] = measures;
  });
  return rows;
}

// Wählt das Titelbild aus einer Bildliste: bevorzugt ein bewusst als 'produkt'
// markiertes Bild, sonst das erste echte Produktfoto (Bilder der KI-Analyse-Gruppe
// wie Größentabellen werden übersprungen), sonst das erste Bild. Leer → null.
export function pickThumbnail(images = []) {
  const list = Array.isArray(images) ? images : [];
  return (
    list.find(i => i && i.kind === 'produkt') ||
    list.find(i => i && i.group !== 'analyse') ||
    list[0] ||
    null
  );
}

// --- Papierkorb ------------------------------------------------------------
// Aus der Garderobe gelöschte Teile landen im Papierkorb und werden nach dieser
// Frist automatisch endgültig entfernt (Server-Prune beim Start/Öffnen,
// Client-Prune beim Laden im localStorage-Modus).
export const TRASH_RETENTION_DAYS = 30;

const DAY_MS = 24 * 60 * 60 * 1000;

// Verbleibende Tage bis zur endgültigen Löschung (nie negativ). `now` ist für
// Tests injizierbar. Fehlt/ungültig das Datum, wird die volle Frist angezeigt.
export function daysLeftInTrash(deletedAt, now = Date.now()) {
  const deleted = Date.parse(deletedAt);
  if (Number.isNaN(deleted)) return TRASH_RETENTION_DAYS;
  const remainingMs = deleted + TRASH_RETENTION_DAYS * DAY_MS - now;
  return Math.max(0, Math.ceil(remainingMs / DAY_MS));
}

// True, sobald die Aufbewahrungsfrist überschritten ist. Ein ungültiges Datum
// gilt bewusst NICHT als abgelaufen — lieber behalten als versehentlich löschen.
export function isTrashExpired(deletedAt, now = Date.now()) {
  const deleted = Date.parse(deletedAt);
  if (Number.isNaN(deleted)) return false;
  return now - deleted >= TRASH_RETENTION_DAYS * DAY_MS;
}

// --- Verlauf: gleiche Artikel bündeln --------------------------------------
// Normalisierter Schlüssel eines Verlaufseintrags aus Marke + Name + Kategorie.
// Exakter (groß-/kleinschreib- und leerraumunabhängiger) Abgleich — bewusst KEIN
// Fuzzy-Matching, damit nie unterschiedliche Artikel fälschlich zusammenfallen.
export function articleKey(entry) {
  const norm = (s) => String(s ?? '').trim().toLowerCase().replace(/\s+/g, ' ');
  const e = entry || {};
  // JSON.stringify statt join(sep): sichere, kollisionsfreie Feldgrenzen (keine
  // Verwechslung z. B. von Marke "Nike Air"/Name "" mit Marke "Nike"/Name "Air").
  return JSON.stringify([norm(e.brand), norm(e.name), norm(e.category)]);
}

// Fasst Verlaufseinträge mit gleichem articleKey zu Stapeln zusammen. Die
// Eingangsreihenfolge (im Verlauf: neueste zuerst) bleibt erhalten — für die
// Versuche innerhalb eines Stapels wie für die Reihenfolge der Stapel (nach dem
// ersten = neuesten Auftreten). So landen wiederholt geprüfte Artikel zusammen,
// egal wie viele andere Einträge dazwischen liegen.
export function groupHistory(entries = []) {
  const list = Array.isArray(entries) ? entries : [];
  const map = new Map();
  const order = [];
  for (const entry of list) {
    const key = articleKey(entry);
    if (!map.has(key)) {
      map.set(key, []);
      order.push(key);
    }
    map.get(key).push(entry);
  }
  return order.map(key => {
    const groupEntries = map.get(key);
    const head = groupEntries[0];
    return { key, brand: head.brand, name: head.name, category: head.category, entries: groupEntries };
  });
}
