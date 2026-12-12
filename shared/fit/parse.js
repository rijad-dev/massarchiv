// Tabellenwerte und Größenlabels lesen. Rein, ohne Abhängigkeiten.
//
// Größentabellen enthalten in der Praxis alles: "82", "82,5", "96-101", "80/82",
// '32"', "32 1/2", "81/32" (cm und Zoll in einer Zelle), "48~50". Ein Wert, der
// nicht sicher lesbar ist, ergibt null, nie 0: ein fehlender Wert darf nie als
// Maß durchgehen.

const INCH_TO_CM = 2.54;
const FRACTIONS = { '½': 0.5, '¼': 0.25, '¾': 0.75 };

function single(value, isInch) {
  return { value, min: value, max: value, isRange: false, isInch };
}

export function parseMeasureValue(raw) {
  if (raw === null || raw === undefined) return null;
  if (typeof raw === 'number') return Number.isFinite(raw) && raw >= 0 ? single(raw, false) : null;

  let s = String(raw).trim();
  if (!s || /^[±+]/.test(s)) return null;

  // Zoll erkennen, bevor die Zeichen wegfallen.
  const isInch = /("|''|\bin\b|\binch|\bzoll)/i.test(s);
  const factor = isInch ? INCH_TO_CM : 1;

  s = s
    .replace(/(zentimeter|cm|inches|inch|in\b|zoll)/gi, '')
    .replace(/["'']/g, '')
    .replace(/\s*(bis|to)\s*/gi, '-')
    .trim();

  // Gemischter Bruch: "32 1/2" oder "32½".
  const mixed = s.match(/^(\d+)\s+(\d)\/(2|4|8)$/);
  if (mixed) return single((Number(mixed[1]) + Number(mixed[2]) / Number(mixed[3])) * factor, isInch);
  const glyph = s.match(/^(\d+)\s*([½¼¾])$/);
  if (glyph) return single((Number(glyph[1]) + FRACTIONS[glyph[2]]) * factor, isInch);

  s = s.replace(/\s+/g, '').replace(/,/g, '.');

  const range = s.match(/^(\d+(?:\.\d+)?)[-–—/~](\d+(?:\.\d+)?)$/);
  if (range) {
    const a = parseFloat(range[1]);
    const b = parseFloat(range[2]);
    if (!Number.isFinite(a) || !Number.isFinite(b)) return null;
    const lo = Math.min(a, b);
    const hi = Math.max(a, b);
    // "81/32": cm und Zoll nebeneinander. Ein echter Bereich liegt nie so weit auseinander.
    if (s.includes('/') && lo < hi * 0.6) return single(hi, false);
    return { value: ((lo + hi) / 2) * factor, min: lo * factor, max: hi * factor, isRange: true, isInch };
  }

  if (!/^\d+(?:\.\d+)?$/.test(s)) return null;
  const value = parseFloat(s);
  return Number.isFinite(value) ? single(value * factor, isInch) : null;
}

const SIZE_ALIASES = { XXL: '2XL', XXXL: '3XL', XXXXL: '4XL', XXS: '2XS', XXXS: '3XS' };
const SIZE_NOISE = new Set(['EU', 'GR', 'GROESSE', 'GRÖSSE', 'GRÖßE', 'SIZE', 'US', 'UK', 'IT', 'FR']);

function sizeTokens(label) {
  return String(label ?? '')
    .toUpperCase()
    .split(/[\s\-/_(),.|:]+/)
    .filter(Boolean)
    .map((t) => SIZE_ALIASES[t] ?? t)
    .map((t) => (/^W\d+$/.test(t) ? t.slice(1) : t))
    .filter((t) => !SIZE_NOISE.has(t));
}

export function normalizeSizeLabel(label) {
  return sizeTokens(label).join(' ');
}

// Findet die Tabellengröße zu einer frei eingegebenen besessenen Größe.
// Kein sicherer Treffer → null (dann fragt die Oberfläche, statt zu raten).
export function matchOwnedSize(owned, sizes) {
  const list = (Array.isArray(sizes) ? sizes : []).map((s) => String(s ?? '').trim()).filter(Boolean);
  const o = String(owned ?? '').trim();
  if (!o || !list.length) return null;

  const exact = list.find((s) => s === o);
  if (exact) return exact;
  const caseless = list.find((s) => s.toLowerCase() === o.toLowerCase());
  if (caseless) return caseless;

  const want = sizeTokens(o);
  if (!want.length) return null;
  const candidates = list.filter((s) => {
    const have = sizeTokens(s);
    return want.every((t) => have.includes(t));
  });
  if (candidates.length <= 1) return candidates[0] ?? null;

  const leading = candidates.filter((s) => sizeTokens(s)[0] === want[0]);
  if (leading.length === 1) return leading[0];
  const pool = leading.length ? leading : candidates;
  const fewest = Math.min(...pool.map((s) => sizeTokens(s).length));
  const best = pool.filter((s) => sizeTokens(s).length === fewest);
  return best.length === 1 ? best[0] : null;
}
