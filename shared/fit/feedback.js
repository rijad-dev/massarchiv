// Rückmeldung pro Körperstelle. Statt einer Passform für das ganze Teil sagt
// jede Region, wie sie sitzt: −2 zu eng/kurz, −1 etwas, 0 passt, +1 etwas
// weit/lang, +2 zu weit/lang. Das ist der Rohstoff des Komfortfenster-Modells.

const TOP_REGIONS = ['brust', 'schultern', 'laenge', 'aermel'];
const BOTTOM_REGIONS = ['bund', 'huefte', 'oberschenkel', 'laenge'];

export const REGIONS_BY_CATEGORY = {
  'T-Shirt': TOP_REGIONS,
  'Longsleeve': TOP_REGIONS,
  'Hoodie / Pullover': TOP_REGIONS,
  'Jacke': TOP_REGIONS,
  'Hose / Jeans': BOTTOM_REGIONS,
  'Shorts': BOTTOM_REGIONS,
  'Schuhe': ['fusslaenge', 'fussbreite'],
  'Accessoires': [],
  'Sonstiges': [],
};

const DECISIVE = {
  'T-Shirt': ['brust'],
  'Longsleeve': ['brust'],
  'Hoodie / Pullover': ['brust'],
  'Jacke': ['brust'],
  // Die Hüfte entscheidet bewusst nicht: Sie hängt stark vom Schnitt ab
  // und kippte im Backtest Empfehlungen. Sie bleibt ein Hinweis.
  'Hose / Jeans': ['bund'],
  'Shorts': ['bund'],
  'Schuhe': ['fusslaenge'],
};

export const REGION_LABELS = {
  brust: 'Brust',
  schultern: 'Schultern',
  laenge: 'Länge',
  aermel: 'Ärmel',
  bund: 'Bund',
  huefte: 'Hüfte',
  oberschenkel: 'Oberschenkel',
  fusslaenge: 'Länge',
  fussbreite: 'Breite',
};

const LENGTH_REGIONS = new Set(['laenge', 'aermel', 'fusslaenge']);
const SCALES = {
  umfang: ['zu eng', 'etwas eng', 'passt', 'etwas weit', 'zu weit'],
  laenge: ['zu kurz', 'etwas kurz', 'passt', 'etwas lang', 'zu lang'],
};

export const FIT_LABELS = ['Perfekte Passform', 'Etwas eng', 'Zu eng', 'Etwas locker', 'Zu weit', 'Ungetragen / unsicher'];
const LEGACY_VALUES = { 'Perfekte Passform': 0, 'Etwas eng': -1, 'Zu eng': -2, 'Etwas locker': 1, 'Zu weit': 2 };
const VALUE_TO_LEGACY = { 0: 'Perfekte Passform', '-1': 'Etwas eng', '-2': 'Zu eng', 1: 'Etwas locker', 2: 'Zu weit' };

const isTop = (category) => TOP_REGIONS === REGIONS_BY_CATEGORY[category];

export function regionsFor(category) {
  return REGIONS_BY_CATEGORY[category] ?? [];
}

export function decisiveRegions(category) {
  return DECISIVE[category] ?? [];
}

export function isModeled(category) {
  return regionsFor(category).length > 0;
}

export function scaleFor(region) {
  return LENGTH_REGIONS.has(region) ? 'laenge' : 'umfang';
}

export function valueLabel(region, value) {
  if (value === null || value === undefined || !Number.isInteger(value) || Math.abs(value) > 2) return 'offen';
  return SCALES[scaleFor(region)][value + 2];
}

export function regionAxes(region, category) {
  switch (region) {
    case 'brust': return ['brust'];
    case 'schultern': return ['schulterbreite'];
    case 'aermel': return ['aermellaenge'];
    case 'bund': return ['bund'];
    case 'huefte': return ['huefte'];
    case 'oberschenkel': return ['oberschenkel'];
    case 'laenge': return isTop(category) ? ['laenge'] : ['beininnenlaenge', 'laenge'];
    case 'fusslaenge': return ['innensohle', 'aussenlaenge'];
    default: return [];
  }
}

export function axisRegion(axis, category) {
  return regionsFor(category).find((r) => regionAxes(r, category).includes(axis)) ?? null;
}

export function legacyFitToValue(fit) {
  return Object.prototype.hasOwnProperty.call(LEGACY_VALUES, fit) ? LEGACY_VALUES[fit] : null;
}

export function valueToLegacyFit(value) {
  return VALUE_TO_LEGACY[value] ?? 'Ungetragen / unsicher';
}

// Gesamt-Passform für Altfeld und Badges: die schlechteste Umfangs-Region
// (eng/weit, keine Längen), damit auch eine enge Hüfte sichtbar bleibt; bei
// gleichem Betrag wiegt zu eng schwerer als zu weit.
export function deriveOverallFit(feedback, category) {
  if (!feedback) return 'Ungetragen / unsicher';
  const values = regionsFor(category)
    .filter((r) => scaleFor(r) === 'umfang')
    .map((r) => feedback[r])
    .filter((v) => Number.isInteger(v));
  if (!values.length) return 'Ungetragen / unsicher';
  const worst = values.reduce((w, v) => (Math.abs(v) > Math.abs(w) || (Math.abs(v) === Math.abs(w) && v < w) ? v : w));
  return valueToLegacyFit(worst);
}
