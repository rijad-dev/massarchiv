// Achsen-Katalog: freie Spaltennamen aus Größentabellen auf kanonische Maße
// abbilden. Rein und ohne Abhängigkeiten, läuft in Browser und Node.
//
// Reihenfolge ist Absicht: zuerst Körpermaße und bekannte Fehlzuordnungen
// ausschließen, dann spezifische Achsen, zuletzt die Sammelbegriffe Länge und
// Umfang. Was nicht eindeutig passt, bekommt keine Achse. Lieber eine Spalte
// weniger vergleichen als die falsche.

export const AXIS_CLASS = { UMFANG: 'umfang', BREITE: 'breite', LAENGE: 'laenge' };

export const AXES = [
  { key: 'bund', label: 'Bund', axisClass: AXIS_CLASS.UMFANG },
  { key: 'huefte', label: 'Hüfte', axisClass: AXIS_CLASS.UMFANG },
  { key: 'brust', label: 'Brust', axisClass: AXIS_CLASS.UMFANG },
  { key: 'saum', label: 'Saumweite', axisClass: AXIS_CLASS.UMFANG },
  { key: 'oberschenkel', label: 'Oberschenkel', axisClass: AXIS_CLASS.UMFANG },
  { key: 'schulterbreite', label: 'Schulterbreite', axisClass: AXIS_CLASS.BREITE },
  { key: 'aermellaenge', label: 'Ärmellänge', axisClass: AXIS_CLASS.LAENGE },
  { key: 'beininnenlaenge', label: 'Innenbeinlänge', axisClass: AXIS_CLASS.LAENGE },
  { key: 'leibhoehe', label: 'Leibhöhe', axisClass: AXIS_CLASS.LAENGE },
  { key: 'innensohle', label: 'Innensohle', axisClass: AXIS_CLASS.LAENGE },
  { key: 'aussenlaenge', label: 'Außenlänge', axisClass: AXIS_CLASS.LAENGE },
  { key: 'laenge', label: 'Länge', axisClass: AXIS_CLASS.LAENGE },
  { key: 'umfang', label: 'Umfang', axisClass: AXIS_CLASS.UMFANG },
];

const AXIS_BY_KEY = new Map(AXES.map((a) => [a.key, a]));

export function axisInfo(key) {
  return AXIS_BY_KEY.get(key) ?? null;
}

export function axisLabel(key) {
  return AXIS_BY_KEY.get(key)?.label ?? key;
}

export function axisClassOf(key) {
  return AXIS_BY_KEY.get(key)?.axisClass ?? null;
}

// Körpermaße: Angaben über den Menschen, nicht über das Kleidungsstück.
const BODY_RE = /(k(ö|oe)rper\s*(gr(ö|oe)(ß|ss)e|h(ö|oe)he|l(ä|ae)nge)|empfohl|recommend|gewicht|weight|\(kg\)|\bkg\b|身高|体重|statur)/;

// Spalten, die nach einer Achse klingen, aber etwas anderes messen.
const EXCLUDE_RE = /(unterbrust|(ä|ae)rmel\s*(weite|(ö|oe)ffnung|saum|bund)|sleeve\s*(width|opening)|\bcuff|b(ü|ue)ndchen|bundh(ö|oe)he|waistband\s*height|kragen|collar|\bneck|gr(ö|oe)(ß|ss)en?$|schuhgr(ö|oe)(ß|ss)e)/;

// Höhe/Height ist doppeldeutig: Länge des Teils oder Körpergröße. Nur Werte entscheiden.
const HEIGHT_RE = /^(height|h(ö|oe)he)\b/;
const BODY_HEIGHT_MIN = 140;

const RULES = [
  { axis: 'leibhoehe', re: /(leibh(ö|oe)he|\brise\b|前浪|后浪|前裆|后裆|fourche)/ },
  { axis: 'beininnenlaenge', re: /(beininnen|innenbein|beinl(ä|ae)nge|inseam|inside\s*leg|schrittl(ä|ae)nge|schrittnaht|entrejambe|内长|内裆)/ },
  { axis: 'aermellaenge', re: /((ä|ae)rmel|sleeve|arml(ä|ae)nge|袖长|袖長|manche)/ },
  { axis: 'innensohle', re: /(innensohle|einlegesohle|insole|fu(ß|ss)l(ä|ae)nge|foot\s*length|脚长|semelle)/ },
  { axis: 'aussenlaenge', re: /(au(ß|ss)enl(ä|ae)nge|au(ß|ss)ensohle|outsole|outseam|schuhl(ä|ae)nge)/ },
  // „Länge ab Schulter" und „Shoulder to hem" sind Körperlängen, keine Schulterbreite.
  { axis: 'laenge', re: /(l(ä|ae)nge\s*ab\s*schulter|shoulder\s*to\s*hem|high\s*point\s*shoulder)/ },
  { axis: 'bund', re: /(bund|waist|taille|talje|腰围|腰圍|tour\s*de\s*taille)/ },
  { axis: 'huefte', re: /(h(ü|ue)ft|\bhip|ges(ä|ae)(ß|ss)|\bseat|臀围|臀圍|hanche|hofte|h(ø|oe)fte)/ },
  { axis: 'oberschenkel', re: /(oberschenkel|thigh|大腿|cuisse)/ },
  { axis: 'brust', re: /(brust|chest|oberweite|\bbust\b|pit\s*to\s*pit|\bp2p\b|胸围|胸圍|poitrine|bryst|body\s*width|k(ö|oe)rperbreite)/ },
  { axis: 'saum', re: /(saum|leg\s*opening|foot\s*opening|bein\s*(ö|oe)ffnung|beinweite|fu(ß|ss)weite|\bhem\b|脚口|裤脚)/ },
  { axis: 'schulterbreite', re: /(schulter|shoulder|肩宽|肩寬|(é|e)paule|skulder)/ },
  { axis: 'laenge', re: /(l(ä|ae)nge|length|longueur|衣长|衣長|裤长|裤長|l(æ|ae)ngde)/ },
  { axis: 'umfang', re: /(umfang|circumference)/ },
];

function median(nums) {
  const s = nums.filter((n) => Number.isFinite(n)).sort((a, b) => a - b);
  if (!s.length) return NaN;
  const mid = Math.floor(s.length / 2);
  return s.length % 2 ? s[mid] : (s[mid - 1] + s[mid]) / 2;
}

// Ordnet einen Spaltennamen einer Achse zu.
// `category` macht Schuh-Längen eindeutig, `values` entscheidet bei Höhe/Height.
export function canonicalAxis(name, { category, values } = {}) {
  const n = String(name ?? '').trim().toLowerCase();
  const none = { axis: null, bodyMeasure: false };
  if (!n) return none;

  if (BODY_RE.test(n)) return { axis: null, bodyMeasure: true };
  if (EXCLUDE_RE.test(n)) return none;

  if (HEIGHT_RE.test(n)) {
    const m = median(Array.isArray(values) ? values : []);
    if (Number.isFinite(m) && m >= BODY_HEIGHT_MIN) return { axis: null, bodyMeasure: true };
    return { axis: category === 'Schuhe' ? 'aussenlaenge' : 'laenge', bodyMeasure: false };
  }

  const rule = RULES.find((r) => r.re.test(n));
  if (!rule) return none;

  let axis = rule.axis;
  if (axis === 'aussenlaenge' && category !== 'Schuhe') axis = 'laenge';
  if (axis === 'laenge' && category === 'Schuhe') axis = 'aussenlaenge';
  return { axis, bodyMeasure: false };
}
