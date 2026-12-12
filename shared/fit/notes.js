// Passform-Notizen in Regionen-Vorschläge übersetzen. Regelbasiert, keine KI:
// Die Vorschläge muss der Nutzer bestätigen, sie dürfen nur nachvollziehbar
// sein und nie die Richtung umkehren. Was unklar ist, bleibt offen.

import { regionsFor, decisiveRegions, legacyFitToValue, isModeled, REGIONS_BY_CATEGORY } from './feedback.js';

const REGION_WORDS = [
  ['oberschenkel', /(oberschenkel|schenkel|thigh|schritt|crotch)/],
  ['huefte', /(h(ü|ue)fte|\bhip|ges(ä|ae)(ß|ss)|\bpo\b|hintern|\bhinten)/],
  ['bund', /(\bbund|taille|waist)/],
  ['aermel', /((ä|ae)rmel|sleeve)/],
  ['schultern', /(schulter|shoulder)/],
  ['brust', /(brust|chest|oberweite)/],
  ['laenge', /(l(ä|ae)nge\b|length)/],
];

// Reihenfolge: Wünsche („gerne kürzer“) vor Zuständen, weil sie die
// Gegenrichtung meinen: wer es kürzer möchte, empfindet es als zu lang.
const DIRECTIONS = [
  { re: /\bl(ä|ae)nger\b/, scale: 'laenge', sign: -1 },
  { re: /\bk(ü|ue)rzer\b/, scale: 'laenge', sign: 1 },
  { re: /\bweiter\b/, scale: 'umfang', sign: -1 },
  { re: /\benger\b/, scale: 'umfang', sign: 1 },
  { re: /(\bkurz|\bshort)/, scale: 'laenge', sign: -1 },
  { re: /(\blang\b|\blong\b)/, scale: 'laenge', sign: 1 },
  { re: /(\beng\b|\bknapp|tight|spannt|dr(ü|ue)ckt|zu klein)/, scale: 'umfang', sign: -1 },
  { re: /(\bweit\b|locker|\bbreit|loose|baggy|zu gro(ß|ss)|rutscht)/, scale: 'umfang', sign: 1 },
];

const MILD = /(etwas|leicht|bisschen|minimal|ein wenig|ein klein|\btick|\beher)/;
const STRONG = /(\bzu\b|\bsehr\b|extrem|deutlich|total|komplett)/;
const NEGATION = /(\bnicht\b|\bkein|\bnie\b)/;
const PRAISE = /(perfekt|sehr gut|\bgut\b|passt|super|ideal|\btop\b)/;
const COMFORT = /(angenehm|besser|lieber|bequem)/;
const LENGTH_REGIONS = new Set(['laenge', 'aermel', 'fusslaenge']);

const isTop = (category) => REGIONS_BY_CATEGORY[category] === REGIONS_BY_CATEGORY['T-Shirt'];

function intensity(clause) {
  if (MILD.test(clause)) return { level: 1, explicit: true };
  if (STRONG.test(clause)) return { level: 2, explicit: true };
  const cm = clause.match(/(\d+(?:[.,]\d+)?)\s*cm/);
  if (cm) return { level: parseFloat(cm[1].replace(',', '.')) >= 4 ? 2 : 1, explicit: false };
  return { level: 1, explicit: false };
}

function defaultRegion(scale, clause, category) {
  if (category === 'Schuhe') return /(breit|schmal|width)/.test(clause) ? 'fussbreite' : 'fusslaenge';
  if (scale === 'laenge') return 'laenge';
  if (isTop(category)) return 'brust';
  return /breit/.test(clause) ? 'huefte' : 'bund';
}

function shoeWish(text, ownedSize) {
  const owned = parseFloat(String(ownedSize ?? '').replace(',', '.'));
  if (!Number.isFinite(owned) || !COMFORT.test(text)) return null;
  const nums = (text.match(/\d+(?:[.,]\d+)?/g) || []).map((n) => parseFloat(n.replace(',', '.')));
  if (nums.some((n) => n > owned && n - owned <= 3)) return -1;
  if (nums.some((n) => n < owned && owned - n <= 3)) return 1;
  return null;
}

export function parseFitNote(note, category, { ownedSize } = {}) {
  const text = String(note ?? '').toLowerCase().trim();
  if (!text || !isModeled(category)) return {};
  const allowed = new Set(regionsFor(category));
  const found = new Map();
  const put = (region, value, explicit) => {
    if (!allowed.has(region)) return;
    const old = found.get(region);
    if (!old || (explicit && !old.explicit)) found.set(region, { value, explicit });
  };

  if (category === 'Schuhe') {
    const wish = shoeWish(text, ownedSize);
    if (wish !== null) put('fusslaenge', wish, true);
  }

  let praised = false;
  for (const clause of text.split(/[.;!?\n,]+|\bnur\b/).map((c) => c.trim()).filter(Boolean)) {
    const regions = REGION_WORDS.filter(([r, re]) => allowed.has(r) && re.test(clause)).map(([r]) => r);
    const dir = DIRECTIONS.find((d) => d.re.test(clause));
    if (!dir) {
      if (PRAISE.test(clause) && !NEGATION.test(clause)) praised = true;
      continue;
    }
    const fits = regions.filter((r) => LENGTH_REGIONS.has(r) === (dir.scale === 'laenge'));
    if (NEGATION.test(clause)) {
      fits.forEach((r) => put(r, 0, true));
      continue;
    }
    const { level, explicit } = intensity(clause);
    const targets = fits.length ? fits : [defaultRegion(dir.scale, clause, category)];
    targets.forEach((r) => put(r, dir.sign * level, explicit));
  }

  if (praised) decisiveRegions(category).forEach((r) => { if (!found.has(r)) put(r, 0, false); });
  return Object.fromEntries([...found].map(([r, { value }]) => [r, value]));
}

// Vorschlag für ein ganzes Teil: Notiz plus alte Gesamt-Passform.
// Erklärt die Notiz die alte Angabe (gleiche Richtung), gelten die übrigen
// entscheidenden Regionen als passend. Sonst gilt die alte Angabe für sie.
export function suggestFeedback(garment) {
  const category = garment?.category;
  if (!isModeled(category)) return {};
  const out = Object.fromEntries(regionsFor(category).map((r) => [r, null]));
  const parsed = parseFitNote(garment.fitNote, category, { ownedSize: garment.ownedSize });
  Object.assign(out, parsed);

  const v = legacyFitToValue(garment.fit);
  if (v === null) return out;
  const explained = v !== 0 && Object.values(parsed).some((p) => p !== 0 && Math.sign(p) === Math.sign(v));
  const fill = explained || v === 0 ? 0 : v;
  decisiveRegions(category).forEach((r) => { if (out[r] === null) out[r] = fill; });
  return out;
}
