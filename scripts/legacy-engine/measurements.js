// Größentabellen lesen: Maßnamen auf kanonische Achsen abbilden, Werte robust
// parsen, Halb- vs. Ganzumfang bestimmen.
//
// Bewusst rein (kein React/DOM/Netz) und bewusst OHNE Passform-Wissen — das
// liegt in fitModel.js. Hier geht es nur darum, aus einer Tabelle verlässliche
// Zahlen zu gewinnen.
//
// WICHTIG: Diese Datei darf helpers.js NICHT importieren — helpers.chartToPlain
// importiert umgekehrt parseMeasureValue von hier (sonst Zyklus).

// Maß-Klassen. Sie entscheiden, wie ein Wert zu behandeln ist:
//   umfang  — ringsum gemessen; kann flach (halb) angegeben sein → ×2
//   breite  — flächig gemessen (Schulterbreite); nie verdoppeln
//   laenge  — Längsmaß; „zu eng" sagt darüber nichts aus
export const AXIS_CLASS = { UMFANG: 'umfang', BREITE: 'breite', LAENGE: 'laenge' };

// Kanonische Achsen mit Synonymen. Deutsch und Englisch, weil Größentabellen
// aus Foto-Importen beides liefern (siehe ImageImport: die Spaltenüberschriften
// werden so übernommen, wie sie in der Tabelle stehen).
//
// `halfThreshold`: Liegt der Median der Spalte darunter, ist der Wert
// vermutlich flach (halber Umfang) gemessen — z. B. Brust 56 statt 112.
export const AXES = [
  {
    key: 'bund',
    label: 'Bund',
    axisClass: AXIS_CLASS.UMFANG,
    halfThreshold: 60,
    re: /(bund(weite)?|waist|taille|taillen|hosenbund)/i,
  },
  {
    key: 'huefte',
    label: 'Hüfte',
    axisClass: AXIS_CLASS.UMFANG,
    halfThreshold: 70,
    re: /(h(ü|ue)ft|hip|ges(ä|ae)ß|gesaess|seat)/i,
  },
  {
    key: 'brust',
    label: 'Brustumfang',
    axisClass: AXIS_CLASS.UMFANG,
    halfThreshold: 70,
    re: /(brust|chest|ober\s*weite|oberweite|bust)/i,
  },
  {
    key: 'saum',
    label: 'Saumweite',
    axisClass: AXIS_CLASS.UMFANG,
    halfThreshold: 40,
    re: /(saum|hem|bein(\s*)?(öffnung|oeffnung)|leg\s*opening|beinweite)/i,
  },
  {
    key: 'schulterbreite',
    label: 'Schulterbreite',
    axisClass: AXIS_CLASS.BREITE,
    halfThreshold: null,
    re: /(schulter|shoulder)/i,
  },
  {
    key: 'aermellaenge',
    label: 'Ärmellänge',
    axisClass: AXIS_CLASS.LAENGE,
    halfThreshold: null,
    re: /((ä|ae)rmel|sleeve|arm\s*l(ä|ae)nge)/i,
  },
  {
    key: 'beininnenlaenge',
    label: 'Beininnenlänge',
    axisClass: AXIS_CLASS.LAENGE,
    halfThreshold: null,
    re: /(beininnen|innenbein|inseam|schrittnaht|inside\s*leg)/i,
  },
  {
    key: 'schrittlaenge',
    label: 'Schrittlänge',
    axisClass: AXIS_CLASS.LAENGE,
    halfThreshold: null,
    re: /(schritt(l(ä|ae)nge)?|rise|front\s*rise|leibh(ö|oe)he)/i,
  },
  {
    key: 'innensohle',
    label: 'Innensohlenlänge',
    axisClass: AXIS_CLASS.LAENGE,
    halfThreshold: null,
    re: /(innensohle|einlegesohle|insole|fu(ß|ss)l(ä|ae)nge)/i,
  },
  {
    key: 'aussenlaenge',
    label: 'Außenlänge',
    axisClass: AXIS_CLASS.LAENGE,
    halfThreshold: null,
    re: /(au(ß|ss)enl(ä|ae)nge|outsole|au(ß|ss)ensohle)/i,
  },
  // Muss NACH den spezifischen Längen stehen: „Ärmellänge" darf nicht hier landen.
  {
    key: 'laenge',
    label: 'Länge',
    axisClass: AXIS_CLASS.LAENGE,
    halfThreshold: null,
    re: /(l(ä|ae)nge|length|h(ö|oe)he|height)/i,
  },
  // Auffangnetz: alles, was „…umfang" heißt, aber keine eigene Achse hat.
  {
    key: 'umfang',
    label: 'Umfang',
    axisClass: AXIS_CLASS.UMFANG,
    halfThreshold: 70,
    re: /umfang|circumference/i,
  },
];

const AXIS_BY_KEY = new Map(AXES.map(a => [a.key, a]));

// Ordnet einen freien Maßnamen einer kanonischen Achse zu. Reihenfolge zählt:
// Das erste passende Muster gewinnt, deshalb stehen spezifische Achsen oben.
// Unbekannte Namen (z. B. Buchstabenspalten „A"/„B") ergeben null — sie werden
// dann von der Rechnung ignoriert statt falsch zugeordnet.
export function canonicalAxis(name) {
  const n = String(name ?? '').trim();
  if (!n) return null;
  return AXES.find(a => a.re.test(n))?.key ?? null;
}

export function axisInfo(key) {
  return AXIS_BY_KEY.get(key) ?? null;
}

export function axisClassOf(key) {
  return AXIS_BY_KEY.get(key)?.axisClass ?? null;
}

export function axisLabel(key) {
  return AXIS_BY_KEY.get(key)?.label ?? key;
}

const INCH_TO_CM = 2.54;

// Liest einen Tabellenwert. Größentabellen enthalten in der Praxis alles:
// "82", "96-101", "82,5", "82 cm", '32"', "80/82".
//
// Rückgabe: { value, min, max, isRange, isInch } — `value` ist bei Bereichen die
// Mitte, damit gerechnet werden kann, min/max bleiben für Warnungen erhalten.
// Nicht lesbar → null (nicht 0! Ein fehlender Wert darf nie als Maß durchgehen).
export function parseMeasureValue(raw) {
  if (raw === null || raw === undefined) return null;
  if (typeof raw === 'number') {
    return Number.isFinite(raw) ? { value: raw, min: raw, max: raw, isRange: false, isInch: false } : null;
  }

  let s = String(raw).trim();
  if (!s) return null;

  // Zoll erkennen, bevor die Anführungszeichen wegfallen: 32", 32 in, 32 inch
  const isInch = /("|''|\bin\b|\binch\b|\bzoll\b)/i.test(s);

  // Einheiten und Zoll-Zeichen entfernen, Komma-Dezimal auf Punkt normalisieren.
  // Das Komma ist der stille Fehler in der alten chartToPlain: "82,5" wurde dort
  // zu NaN und landete als roher String im Prompt.
  s = s
    .replace(/(cm|zentimeter|inch|in\b|zoll)/gi, '')
    .replace(/["'']/g, '')
    .replace(/\s+/g, '')
    .replace(/,/g, '.');

  // Bereich: "96-101", "96–101", "80/82", "96 bis 101"
  const range = s.match(/^(-?\d+(?:\.\d+)?)[-–—/](-?\d+(?:\.\d+)?)$/);
  if (range) {
    let min = parseFloat(range[1]);
    let max = parseFloat(range[2]);
    if (!Number.isFinite(min) || !Number.isFinite(max)) return null;
    if (min > max) [min, max] = [max, min];
    if (isInch) { min *= INCH_TO_CM; max *= INCH_TO_CM; }
    return { value: (min + max) / 2, min, max, isRange: true, isInch };
  }

  const single = s.match(/^-?\d+(?:\.\d+)?$/);
  if (!single) return null;
  let value = parseFloat(s);
  if (!Number.isFinite(value)) return null;
  if (isInch) value *= INCH_TO_CM;
  return { value, min: value, max: value, isRange: false, isInch };
}

export function median(nums) {
  if (!nums.length) return NaN;
  const s = [...nums].sort((a, b) => a - b);
  const mid = Math.floor(s.length / 2);
  return s.length % 2 ? s[mid] : (s[mid - 1] + s[mid]) / 2;
}

// Sammelt alle lesbaren Werte einer Spalte.
export function columnValues(chart, mi) {
  if (!chart || !Array.isArray(chart.values)) return [];
  return chart.values
    .map(row => parseMeasureValue(row?.[mi]))
    .filter(Boolean)
    .map(p => p.value);
}

// Bestimmt, ob eine Spalte flach (halber Umfang) oder ringsum gemessen ist.
// Rein heuristisch — Ergebnis 'unbekannt' heißt: der Nutzer muss entscheiden.
// Früher in ImageImport als flagHalfMeasurements verborgen, jetzt exportiert
// und getestet, weil auch die Größen-Engine darauf angewiesen ist.
export function detectMeasureKind(name, values) {
  const axis = canonicalAxis(name);
  const info = axis ? axisInfo(axis) : null;
  // Nur Umfänge können überhaupt flach angegeben sein.
  if (!info || info.axisClass !== AXIS_CLASS.UMFANG || info.halfThreshold === null) {
    return 'umfang';
  }
  // „1/2 Brust", „halbe Weite", „flat" → eindeutig flach
  if (/(1\s*\/\s*2|½|halb|flat|flach)/i.test(String(name ?? ''))) return 'flach';

  const nums = (values || []).filter(v => Number.isFinite(v));
  if (!nums.length) return 'unbekannt';
  return median(nums) < info.halfThreshold ? 'flach' : 'umfang';
}

// Was gilt für Spalte `mi`? Ein gespeichertes Kennzeichen schlägt die Heuristik —
// nur so ist die Verwechslung dauerhaft ausgeschlossen. Altbestand ohne
// Kennzeichen wird geschätzt und als `assumed` markiert, damit die Oberfläche
// „unklar" anzeigen kann.
export function resolveMeasureKind(chart, mi) {
  const stored = chart?.measureKinds?.[mi];
  if (stored === 'umfang' || stored === 'flach') return { kind: stored, assumed: false };
  const detected = detectMeasureKind(chart?.measurements?.[mi], columnValues(chart, mi));
  return { kind: detected === 'unbekannt' ? 'umfang' : detected, assumed: true };
}

// Rechnet einen Wert auf den Vollumfang hoch, wenn die Spalte flach gemessen ist.
// Breiten und Längen bleiben immer unverändert.
export function toFullCircumference(value, kind, axisClass) {
  if (!Number.isFinite(value)) return value;
  if (axisClass !== AXIS_CLASS.UMFANG) return value;
  return kind === 'flach' ? value * 2 : value;
}

// Liest eine Tabelle in eine rechenbare Form:
//   { sizes: [...], axes: { bund: { S: {value, min, max, isRange, assumed}, … } } }
// Spalten ohne erkennbare Achse werden übersprungen — lieber weniger vergleichen
// als das Falsche.
export function readChart(chart) {
  const out = { sizes: [], axes: {}, assumedAxes: [] };
  if (!chart || !Array.isArray(chart.measurements) || !Array.isArray(chart.sizes)) return out;

  out.sizes = chart.sizes.map(s => String(s ?? '').trim()).filter(Boolean);

  chart.measurements.forEach((name, mi) => {
    const axis = canonicalAxis(name);
    if (!axis) return;
    const info = axisInfo(axis);
    const { kind, assumed } = resolveMeasureKind(chart, mi);
    if (assumed && info.axisClass === AXIS_CLASS.UMFANG) out.assumedAxes.push(axis);

    const perSize = {};
    chart.sizes.forEach((sizeLabel, si) => {
      const size = String(sizeLabel ?? '').trim();
      if (!size) return;
      const parsed = parseMeasureValue(chart.values?.[si]?.[mi]);
      if (!parsed) return;
      perSize[size] = {
        value: toFullCircumference(parsed.value, kind, info.axisClass),
        min: toFullCircumference(parsed.min, kind, info.axisClass),
        max: toFullCircumference(parsed.max, kind, info.axisClass),
        isRange: parsed.isRange,
        assumed,
        rawName: name,
      };
    });
    // Mehrere Spalten derselben Achse: die erste gewinnt (Tabellen wiederholen
    // gelegentlich dasselbe Maß in anderer Einheit).
    if (!out.axes[axis] && Object.keys(perSize).length) out.axes[axis] = perSize;
  });

  return out;
}

// Hält measureKinds beim Hinzufügen/Entfernen einer Maß-Spalte in Deckung mit
// `measurements`. Ohne das verrutschen die Kennzeichen gegen die Spalten und
// eine Umfangs-Spalte gilt plötzlich als flach gemessen.
export function syncMeasureKinds(chart) {
  const count = Array.isArray(chart?.measurements) ? chart.measurements.length : 0;
  const current = Array.isArray(chart?.measureKinds) ? chart.measureKinds : [];
  const next = Array.from({ length: count }, (_, i) => current[i] ?? null);
  return { ...chart, measureKinds: next };
}
