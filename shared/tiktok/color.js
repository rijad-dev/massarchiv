// Cover-Farben für TikTok-Posts: satte Volltöne, die es so noch nie gab.
//
// Gerechnet wird in OKLab/OKLCH (Björn Ottosson), weil Abstände dort ungefähr
// dem entsprechen, was das Auge als „anders“ sieht. Kandidaten liegen nahe am
// Rand von sRGB, also so satt, wie der Farbton es hergibt. Zu helle Töne fallen
// weg, damit der weiße Kasten sichtbar bleibt, ebenso Braun und Oliv.
//
// Neu heißt: Hex noch nie benutzt, deutlich anders als die letzten Posts und
// spürbar anders als alle früheren. Reicht das irgendwann nicht mehr, werden
// die Abstände stufenweise gelockert; ein schon benutzter Hex-Wert kommt nie.

const RECENT = 20;
const TOP = 8;
const MIN_CHROMA = 0.12;
const MIN_CONTRAST = 1.45;
const TIERS = [
  { recent: 0.08, all: 0.025 },
  { recent: 0.05, all: 0.015 },
  { recent: 0.03, all: 0 },
  { recent: 0, all: 0 },
];

const toLinear = (c) => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4);
const toGamma = (c) => (c <= 0.0031308 ? 12.92 * c : 1.055 * c ** (1 / 2.4) - 0.055);
const clamp01 = (v) => Math.min(1, Math.max(0, v));

function oklabToLinear(L, a, b) {
  const l = (L + 0.3963377774 * a + 0.2158037573 * b) ** 3;
  const m = (L - 0.1055613458 * a - 0.0638541728 * b) ** 3;
  const s = (L - 0.0894841775 * a - 1.291485548 * b) ** 3;
  return [
    4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s,
    -1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s,
    -0.0041960863 * l - 0.7034186147 * m + 1.707614701 * s,
  ];
}

function lchToLinear(L, C, h) {
  const rad = (h * Math.PI) / 180;
  return oklabToLinear(L, C * Math.cos(rad), C * Math.sin(rad));
}

const inGamut = (rgb) => rgb.every((v) => v >= -1e-4 && v <= 1 + 1e-4);

function linearToHex(rgb) {
  return `#${rgb.map((v) => Math.round(clamp01(toGamma(clamp01(v))) * 255).toString(16).padStart(2, '0')).join('')}`;
}

function hexToLinear(hex) {
  const m = String(hex ?? '').trim().toLowerCase().match(/^#?([0-9a-f]{6})$/);
  if (!m) return null;
  return [0, 2, 4].map((i) => toLinear(parseInt(m[1].slice(i, i + 2), 16) / 255));
}

export function normalizeHex(hex) {
  const m = String(hex ?? '').trim().toLowerCase().match(/^#?([0-9a-f]{6})$/);
  return m ? `#${m[1]}` : null;
}

export function hexToOklab(hex) {
  const rgb = hexToLinear(hex);
  if (!rgb) return null;
  const [r, g, b] = rgb;
  const l = Math.cbrt(0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b);
  const m = Math.cbrt(0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b);
  const s = Math.cbrt(0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b);
  return {
    L: 0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s,
    a: 1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s,
    b: 0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s,
  };
}

export function oklchToHex(L, C, h) {
  return linearToHex(lchToLinear(L, C, h));
}

const labDistance = (p, q) => Math.hypot(p.L - q.L, p.a - q.a, p.b - q.b);

export function deltaE(hexA, hexB) {
  const p = hexToOklab(hexA);
  const q = hexToOklab(hexB);
  return p && q ? labDistance(p, q) : Infinity;
}

export function contrastWithWhite(hex) {
  const rgb = hexToLinear(hex);
  if (!rgb) return 0;
  const y = 0.2126 * rgb[0] + 0.7152 * rgb[1] + 0.0722 * rgb[2];
  return 1.05 / (y + 0.05);
}

// Höchste Sättigung, die bei Helligkeit L und Farbton h noch in sRGB liegt.
function maxChroma(L, h) {
  let lo = 0;
  let hi = 0.4;
  for (let i = 0; i < 24; i++) {
    const mid = (lo + hi) / 2;
    if (inGamut(lchToLinear(L, mid, h))) lo = mid;
    else hi = mid;
  }
  return lo;
}

// Helligkeit, bei der ein Farbton am sattesten ist.
function cuspL(h) {
  let best = 0.5;
  let bestC = -1;
  for (let L = 0.3; L <= 0.96; L += 0.005) {
    const c = maxChroma(L, h);
    if (c > bestC) {
      bestC = c;
      best = L;
    }
  }
  return best;
}

// Namen nach OKLCH-Farbton, nur für die Oberfläche.
const NAMES = [
  [15, 'Pink'], [38, 'Signalrot'], [62, 'Orange'], [85, 'Bernstein'], [112, 'Gelb'], [132, 'Limette'],
  [165, 'Grün'], [200, 'Türkis'], [222, 'Cyan'], [250, 'Azur'], [272, 'Kobalt'], [290, 'Ultramarin'],
  [315, 'Violett'], [350, 'Magenta'], [360, 'Pink'],
];

export function colorName(h) {
  const deg = ((Number(h) % 360) + 360) % 360;
  return NAMES.find(([limit]) => deg < limit)?.[1] ?? 'Pink';
}

function describe(hex) {
  const lab = hexToOklab(hex);
  const c = Math.hypot(lab.a, lab.b);
  const h = ((Math.atan2(lab.b, lab.a) * 180) / Math.PI + 360) % 360;
  return { hex, l: lab.L, c, h, lab };
}

function acceptable(d) {
  if (d.c < MIN_CHROMA) return false;
  if (contrastWithWhite(d.hex) < MIN_CONTRAST) return false;
  if (d.h >= 50 && d.h <= 110 && d.l < 0.7) return false;
  return true;
}

let cached = null;

// Alle Kandidaten: Farbtöne in 2°-Schritten, Helligkeiten um den sattesten
// Punkt, Sättigung knapp innerhalb von sRGB.
export function colorCandidates() {
  if (cached) return cached;
  const seen = new Set();
  const out = [];
  for (let h = 0; h < 360; h += 2) {
    const cusp = cuspL(h);
    for (let off = -0.1; off <= 0.1001; off += 0.025) {
      const L = cusp + off;
      if (L < 0.3 || L > 0.95) continue;
      const hex = oklchToHex(L, maxChroma(L, h) * 0.985, h);
      if (seen.has(hex)) continue;
      seen.add(hex);
      const d = describe(hex);
      if (acceptable(d)) out.push(d);
    }
  }
  cached = out.map(({ lab, ...rest }) => Object.freeze({ ...rest, lab: Object.freeze(lab) }));
  return cached;
}

const minDistance = (lab, list) => list.reduce((min, other) => Math.min(min, labDistance(lab, other)), Infinity);

// Letzter Ausweg: frei gewürfelte satte Farbe, die es noch nicht gab.
function freeColor(usedSet, random) {
  for (let i = 0; i < 2000; i++) {
    const h = random() * 360;
    const L = Math.min(0.92, Math.max(0.32, cuspL(h) + (random() - 0.5) * 0.24));
    const hex = oklchToHex(L, maxChroma(L, h) * (0.9 + random() * 0.09), h);
    if (!usedSet.has(hex)) return hex;
  }
  for (let n = 0; n < 0xffffff; n++) {
    const hex = `#${Math.floor(random() * 0xffffff).toString(16).padStart(6, '0')}`;
    if (!usedSet.has(hex)) return hex;
  }
  return '#000000';
}

// used: Farben der fertigen Posts, älteste zuerst. shown: im Entwurf schon
// gezeigte Farben (Würfeln), sie kommen nicht wieder und zählen als „zuletzt“.
export function pickColor({ used = [], shown = [], random = Math.random } = {}) {
  const usedHex = used.map(normalizeHex).filter(Boolean);
  const shownHex = shown.map(normalizeHex).filter(Boolean);
  const blocked = new Set([...usedHex, ...shownHex]);
  const usedLab = usedHex.map(hexToOklab);
  const recentLab = [...usedHex.slice(-RECENT), ...shownHex].map(hexToOklab);
  const scored = colorCandidates()
    .filter((c) => !blocked.has(c.hex))
    .map((c) => ({ c, dRecent: minDistance(c.lab, recentLab), dAll: minDistance(c.lab, usedLab) }));

  for (let tier = 0; tier < TIERS.length; tier++) {
    const { recent, all } = TIERS[tier];
    const ok = scored.filter((x) => x.dRecent >= recent && x.dAll >= all);
    if (!ok.length) continue;
    const choices = recentLab.length ? ok.sort((x, y) => y.dRecent - x.dRecent).slice(0, TOP) : ok;
    const { c } = choices[Math.floor(random() * choices.length)];
    return { hex: c.hex, l: c.l, c: c.c, h: c.h, name: colorName(c.h), tier };
  }
  const d = describe(freeColor(blocked, random));
  return { hex: d.hex, l: d.l, c: d.c, h: d.h, name: colorName(d.h), tier: TIERS.length };
}
