// Validierung an der Grenze: Was der Server speichert, muss diesen Prüfungen
// standhalten. Fehlertexte auf Deutsch, damit die Oberfläche sie zeigen kann.

import { CATEGORIES } from './categories.js';
import { regionsFor } from './fit/feedback.js';
import { WISH_STATUS, DISMISS_REASONS, IMPORT_STATES } from './wishlist.js';
import { parseYupooUrl } from './yupoo.js';
import { MAX_WEIGHT_G } from './haul.js';
import { AGENT_IDS } from './agents.js';
import { MAX_FORMATTED_EXPR } from './calc.js';
import { AFF_CODE } from './affiliate.js';
import { MAX_SHARE_NOTE } from './share.js';

const ID = /^[A-Za-z0-9_-]{1,64}$/;
const ISO = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}/;
const UPLOAD_URL = /^\/uploads\/[A-Za-z0-9_.-]+$/;
const YUPOO_PHOTO = /^https:\/\/photo\.yupoo\.com\/[A-Za-z0-9_.~%/-]+$/;
const ALBUM_ID = /^\d{1,20}$/;
const ITEM_ID = /^\d{5,20}$/;
const WEIDIAN_PHOTO = /^https:\/\/([a-z0-9-]+\.)*geilicdn\.com\/[A-Za-z0-9_.~%/-]+$/;
const DAY = /^\d{4}-\d{2}-\d{2}$/;
const PROVIDERS = ['ollama', 'anthropic', 'openai', 'gemini'];
const PRICE_SOURCES = ['weidian', 'hand'];
const RATE_SOURCES = ['ezb', 'hand'];
const MAX_PRICE_CNY = 100_000;
const MAX_PACKAGING_G = 5000;
const MAX_BOX_CM = 200;
const LENGTH_PREFS = ['kuerzer', 'egal', 'laenger'];

const isObj = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);
const isStr = (v, max) => typeof v === 'string' && v.length <= max;

function optStr(obj, key, max, errors, label = key) {
  if (obj[key] === undefined || obj[key] === null) return;
  if (!isStr(obj[key], max)) errors.push(`${label} muss Text mit höchstens ${max} Zeichen sein.`);
}

function isHttpUrl(v) {
  if (!isStr(v, 2000)) return false;
  try {
    const u = new URL(v);
    return u.protocol === 'http:' || u.protocol === 'https:';
  } catch {
    return false;
  }
}

function checkLinks(links, errors) {
  if (links === undefined) return;
  if (!Array.isArray(links) || links.length > 20) {
    errors.push('Links müssen eine Liste mit höchstens 20 Einträgen sein.');
    return;
  }
  if (links.some((l) => !isHttpUrl(l))) errors.push('Jeder Link muss eine http(s)-Adresse sein.');
}

function checkImages(images, thumbnail, errors) {
  if (images !== undefined) {
    if (!Array.isArray(images) || images.length > 40) errors.push('Bilder müssen eine Liste mit höchstens 40 Einträgen sein.');
    else if (images.some((i) => !isObj(i) || !UPLOAD_URL.test(String(i.url)) || (i.thumb != null && !UPLOAD_URL.test(String(i.thumb))))) errors.push('Jedes Bild braucht eine gültige Upload-Adresse.');
  }
  if (thumbnail !== undefined && thumbnail !== null && !UPLOAD_URL.test(String(thumbnail))) {
    errors.push('Das Titelbild braucht eine gültige Upload-Adresse.');
  }
}

export function validateChart(chart, errors) {
  if (chart === undefined || chart === null) return;
  if (!isObj(chart)) {
    errors.push('Die Größentabelle ist ungültig.');
    return;
  }
  const { sizes, columns, values } = chart;
  if (!Array.isArray(sizes) || sizes.length > 30 || sizes.some((s) => !isStr(s, 40))) {
    errors.push('Die Größen der Tabelle sind ungültig.');
    return;
  }
  if (!Array.isArray(columns) || columns.length > 24 || columns.some((c) => !isObj(c) || !isStr(c.name ?? '', 120))) {
    errors.push('Die Spalten der Tabelle sind ungültig.');
    return;
  }
  if (columns.some((c) => c.kind != null && c.kind !== 'umfang' && c.kind !== 'flach')) errors.push('Halb/Ganz-Angabe ungültig.');
  if (columns.some((c) => c.unit != null && !['cm', 'inch', 'mm'].includes(c.unit))) errors.push('Einheit ungültig.');
  if (chart.chartType != null && chart.chartType !== 'kleidung' && chart.chartType !== 'koerper') errors.push('Tabellenart ungültig.');
  const shapeOk = Array.isArray(values)
    && values.length === sizes.length
    && values.every((row) => Array.isArray(row) && row.length === columns.length && row.every((v) => isStr(v ?? '', 40)));
  if (!shapeOk) errors.push('Die Werte der Tabelle passen nicht zu Größen und Spalten.');
}

function checkFeedback(feedback, category, errors) {
  if (feedback === undefined || feedback === null) return;
  if (!isObj(feedback)) {
    errors.push('Die Rückmeldung ist ungültig.');
    return;
  }
  const allowed = new Set(regionsFor(category));
  for (const [region, v] of Object.entries(feedback)) {
    if (!allowed.has(region)) errors.push(`Rückmeldung für unbekannte Stelle „${region}“.`);
    else if (v !== null && !(Number.isInteger(v) && Math.abs(v) <= 2)) errors.push(`Rückmeldung für „${region}“ muss zwischen −2 und +2 liegen.`);
  }
}

// Haul: Gewicht in ganzen Gramm, Preis in ¥ mit Quelle, Haul-Vermerk.
function checkWeight(v, errors) {
  if (v === undefined || v === null) return;
  if (!Number.isInteger(v) || v < 1 || v > MAX_WEIGHT_G) errors.push(`Gewicht muss eine ganze Zahl von 1 bis ${MAX_WEIGHT_G} g sein.`);
}

function checkPrice(p, errors) {
  if (p === undefined || p === null) return;
  if (!isObj(p)) {
    errors.push('Preis ist ungültig.');
    return;
  }
  if (typeof p.cny !== 'number' || !Number.isFinite(p.cny) || p.cny <= 0 || p.cny > MAX_PRICE_CNY) errors.push(`Preis muss über 0 und höchstens ${MAX_PRICE_CNY} ¥ sein.`);
  if (!PRICE_SOURCES.includes(p.source)) errors.push('Unbekannte Preisquelle.');
  if (!ISO.test(String(p.at ?? ''))) errors.push('Der Preis braucht ein Datum.');
  optStr(p, 'sku', 80, errors, 'Größe beim Preis');
}

// Bildanzahl auf doppel.fit, nur vom Server gesetzt.
function checkDoppel(d, errors) {
  if (d === undefined || d === null) return;
  const ok = isObj(d) && Number.isInteger(d.count) && d.count >= 0 && d.count <= 1_000_000 && ISO.test(String(d.at ?? ''));
  if (!ok) errors.push('doppel ist ungültig.');
}

function checkHaul(h, errors) {
  if (h === undefined || h === null) return;
  if (!isObj(h)) {
    errors.push('Haul-Angabe ist ungültig.');
    return;
  }
  if (!ISO.test(String(h.at ?? ''))) errors.push('Die Haul-Angabe braucht ein Datum.');
  optStr(h, 'size', 40, errors, 'Größe im Haul');
}

function checkHaulSettings(h, errors) {
  if (!isObj(h)) {
    errors.push('Haul-Einstellung ist ungültig.');
    return;
  }
  const pack = h.packagingG;
  if (pack !== undefined && pack !== null && (!Number.isInteger(pack) || pack < 0 || pack > MAX_PACKAGING_G)) errors.push(`Verpackung muss 0 bis ${MAX_PACKAGING_G} g sein.`);
  if (h.agent !== undefined && h.agent !== null && !AGENT_IDS.includes(h.agent)) errors.push('Unbekannter Agent.');
  if (h.box !== undefined && h.box !== null) {
    const dims = isObj(h.box) ? [h.box.length, h.box.width, h.box.height] : [];
    if (dims.length !== 3 || !dims.every((v) => Number.isInteger(v) && v >= 1 && v <= MAX_BOX_CM)) errors.push(`Paketmaße müssen ganze Zentimeter von 1 bis ${MAX_BOX_CM} sein.`);
  }
  const r = h.rate;
  if (r === undefined || r === null) return;
  if (!isObj(r)) {
    errors.push('Wechselkurs ist ungültig.');
    return;
  }
  if (typeof r.cnyPerEur !== 'number' || !(r.cnyPerEur >= 1 && r.cnyPerEur <= 20)) errors.push('Der Kurs muss zwischen 1 und 20 ¥ pro € liegen.');
  if (!DAY.test(String(r.date ?? ''))) errors.push('Der Kurs braucht ein Datum.');
  if (!RATE_SOURCES.includes(r.source)) errors.push('Unbekannte Kursquelle.');
}

export function validateGarment(g) {
  const errors = [];
  if (!isObj(g)) return { ok: false, errors: ['Kleidungsstück fehlt.'] };
  if (!ID.test(String(g.id ?? ''))) errors.push('Das Kleidungsstück braucht eine gültige id.');
  if (!CATEGORIES.includes(g.category)) errors.push('Unbekannte Kategorie.');
  optStr(g, 'brand', 200, errors, 'Marke');
  optStr(g, 'name', 200, errors, 'Produktname');
  optStr(g, 'material', 500, errors, 'Material');
  optStr(g, 'fitNote', 2000, errors, 'Passform-Notiz');
  optStr(g, 'productNote', 4000, errors, 'Notiz');
  optStr(g, 'sizeText', 120, errors, 'Größe');
  optStr(g, 'ownedSize', 60, errors, 'Größe');
  if (g.createdAt != null && !ISO.test(String(g.createdAt))) errors.push('createdAt ist kein Datum.');
  if (g.updatedAt != null && !ISO.test(String(g.updatedAt))) errors.push('updatedAt ist kein Datum.');
  if (g.colors !== undefined && (!Array.isArray(g.colors) || g.colors.length > 8 || g.colors.some((c) => !/^#[0-9a-fA-F]{6}$/.test(String(c))))) {
    errors.push('Farben müssen Hex-Werte sein.');
  }
  if (g.flags !== undefined && !isObj(g.flags)) errors.push('flags ist ungültig.');
  checkLinks(g.links, errors);
  checkImages(g.images, g.thumbnail, errors);
  validateChart(g.chart, errors);
  checkFeedback(g.feedback, g.category, errors);
  checkWeight(g.weightG, errors);
  return { ok: errors.length === 0, errors };
}

function checkDismissed(d, errors) {
  if (d === undefined || d === null) return;
  if (!isObj(d) || !Array.isArray(d.reasons) || d.reasons.length > 5 || d.reasons.some((r) => !(r in DISMISS_REASONS))) {
    errors.push('Die Gründe fürs Aussortieren sind ungültig.');
    return;
  }
  if (d.at != null && !ISO.test(String(d.at))) errors.push('Aussortiert-Datum ist kein Datum.');
  optStr(d, 'note', 500, errors, 'Aussortiert-Notiz');
}

// Quellen: Yupoo-Album, Weidian-Artikel, Seite (Browser-Erweiterung). Ihre
// Foto-Adressen müssen vom jeweiligen Bildserver stammen.
// Seiten aus der Browser-Erweiterung bringen ihre Fotos als Uploads mit.
const SOURCE_PHOTO = { yupoo: YUPOO_PHOTO, weidian: WEIDIAN_PHOTO, seite: /(?!)/ };

function checkSource(s, errors) {
  if (s === undefined || s === null) return;
  if (!isObj(s) || !(s.kind in SOURCE_PHOTO) || !isHttpUrl(s.url)) {
    errors.push('Die Quelle ist ungültig.');
    return;
  }
  if (s.albumId != null && !ALBUM_ID.test(String(s.albumId))) errors.push('Die Album-Nummer ist ungültig.');
  if (s.itemId != null && !ITEM_ID.test(String(s.itemId))) errors.push('Die Artikelnummer ist ungültig.');
  optStr(s, 'seller', 80, errors, 'Seller');
  optStr(s, 'title', 300, errors, 'Albumtitel');
  optStr(s, 'description', 4000, errors, 'Albumtext');
  if (s.photoUrls !== undefined && (!Array.isArray(s.photoUrls) || s.photoUrls.length > 80 || s.photoUrls.some((u) => !SOURCE_PHOTO[s.kind].test(String(u))))) {
    errors.push('Die Fotos der Quelle haben ungültige Adressen.');
  }
}

function checkImport(imp, errors) {
  if (imp === undefined || imp === null) return;
  if (!isObj(imp) || !IMPORT_STATES.includes(imp.state)) {
    errors.push('Der Stand des Auslesens ist ungültig.');
    return;
  }
  optStr(imp, 'error', 500, errors, 'Fehlermeldung');
  ['provider', 'model', 'step'].forEach((k) => optStr(imp, k, 120, errors));
  if (imp.aiAt != null && !ISO.test(String(imp.aiAt))) errors.push('aiAt ist kein Datum.');
}

export function validateHistoryEntry(h) {
  const errors = [];
  if (!isObj(h)) return { ok: false, errors: ['Eintrag fehlt.'] };
  if (!ID.test(String(h.id ?? ''))) errors.push('Der Eintrag braucht eine gültige id.');
  if (!ISO.test(String(h.date ?? ''))) errors.push('Der Eintrag braucht ein Datum.');
  if (!CATEGORIES.includes(h.category)) errors.push('Unbekannte Kategorie.');
  optStr(h, 'brand', 200, errors, 'Marke');
  optStr(h, 'name', 200, errors, 'Produktname');
  optStr(h, 'material', 500, errors, 'Material');
  optStr(h, 'productNote', 4000, errors, 'Notiz');
  optStr(h, 'shareNote', MAX_SHARE_NOTE, errors, 'Info zum Teilen');
  if (h.status !== undefined && h.status !== null && !WISH_STATUS.includes(h.status)) errors.push('Unbekannter Status.');
  if (h.colors !== undefined && (!Array.isArray(h.colors) || h.colors.length > 8 || h.colors.some((c) => !/^#[0-9a-fA-F]{6}$/.test(String(c))))) {
    errors.push('Farben müssen Hex-Werte sein.');
  }
  checkLinks(h.links, errors);
  checkImages(h.images, h.thumbnail, errors);
  validateChart(h.chart, errors);
  checkDismissed(h.dismissed, errors);
  checkSource(h.source, errors);
  checkImport(h.import, errors);
  if (h.check !== undefined && h.check !== null && !isObj(h.check)) errors.push('check ist ungültig.');
  checkWeight(h.weightG, errors);
  checkPrice(h.price, errors);
  checkHaul(h.haul, errors);
  checkDoppel(h.doppel, errors);
  return { ok: errors.length === 0, errors };
}

const CALC_KINDS = ['rechnung', 'cny-eur', 'eur-cny'];

// Eintrag im Verlauf des Rechners: Rechnung oder Umrechnung mit Ergebnis,
// bei Umrechnungen dazu der Kurs (¥ je €) zum Zeitpunkt.
export function validateCalcEntry(e) {
  const errors = [];
  if (!isObj(e)) return { ok: false, errors: ['Eintrag fehlt.'] };
  if (!ID.test(String(e.id ?? ''))) errors.push('Der Eintrag braucht eine gültige id.');
  if (!CALC_KINDS.includes(e.kind)) errors.push('Unbekannte Art.');
  if (!isStr(e.expr, MAX_FORMATTED_EXPR) || !e.expr.trim()) errors.push(`Die Rechnung fehlt oder ist länger als ${MAX_FORMATTED_EXPR} Zeichen.`);
  if (!isStr(e.result, 80) || !e.result.trim()) errors.push('Das Ergebnis fehlt oder ist länger als 80 Zeichen.');
  if (typeof e.value !== 'number' || !Number.isFinite(e.value)) errors.push('Der Ergebniswert ist keine Zahl.');
  if (e.rate != null && !(typeof e.rate === 'number' && e.rate > 1 && e.rate < 20)) errors.push('Der Kurs ist ungültig.');
  if (!ISO.test(String(e.at ?? ''))) errors.push('Der Zeitpunkt fehlt.');
  if (e.favorite !== undefined && typeof e.favorite !== 'boolean') errors.push('favorite muss ja oder nein sein.');
  return { ok: errors.length === 0, errors };
}

const SELLER_KINDS = ['yupoo', 'link'];

export function validateSeller(s) {
  const errors = [];
  if (!isObj(s)) return { ok: false, errors: ['Seller fehlt.'] };
  if (!ID.test(String(s.id ?? ''))) errors.push('Der Seller braucht eine gültige id.');
  if (!SELLER_KINDS.includes(s.kind)) errors.push('Unbekannte Seller-Art.');
  if (!isHttpUrl(s.url)) errors.push('Der Seller braucht eine http(s)-Adresse.');
  else if (s.kind === 'yupoo' && !parseYupooUrl(s.url)) errors.push('Das ist keine Yupoo-Seller-Adresse.');
  if (!isStr(s.name, 120) || !s.name.trim()) errors.push('Der Seller braucht einen Namen (höchstens 120 Zeichen).');
  optStr(s, 'host', 200, errors, 'Host');
  optStr(s, 'note', 1000, errors, 'Notiz');
  optStr(s, 'shareNote', MAX_SHARE_NOTE, errors, 'Info zum Teilen');
  if (s.tags !== undefined && (!Array.isArray(s.tags) || s.tags.length > 12 || s.tags.some((t) => !isStr(t, 40)))) {
    errors.push('Höchstens 12 Schlagworte mit je höchstens 40 Zeichen.');
  }
  if (s.favorite !== undefined && typeof s.favorite !== 'boolean') errors.push('favorite muss ja oder nein sein.');
  for (const k of ['createdAt', 'updatedAt', 'lastOpenedAt']) {
    if (s[k] != null && !ISO.test(String(s[k]))) errors.push(`${k} ist kein Datum.`);
  }
  if (s.watch !== undefined && s.watch !== null && !isObj(s.watch)) errors.push('watch ist ungültig.');
  return { ok: errors.length === 0, errors };
}

const PROFILE_FIELDS = ['groesse', 'gewicht', 'kfa', 'brustumfang', 'taillenumfang', 'hueftumfang', 'schulterbreite', 'aermellaenge', 'beininnenlaenge', 'schuhgroesse', 'passformPraeferenz', 'notizen'];

export function validateProfile(p) {
  const errors = [];
  if (!isObj(p)) return { ok: false, errors: ['Steckbrief ist ungültig.'] };
  PROFILE_FIELDS.forEach((f) => optStr(p, f, f === 'notizen' ? 2000 : 200, errors));
  if (p.lengthPref !== undefined && !LENGTH_PREFS.includes(p.lengthPref)) errors.push('Längen-Vorliebe ist ungültig.');
  if (p.custom !== undefined && (!Array.isArray(p.custom) || p.custom.length > 30 || p.custom.some((c) => !isObj(c)))) {
    errors.push('Eigene Felder sind ungültig.');
  }
  return { ok: errors.length === 0, errors };
}

export function validateAppSettings(s) {
  const errors = [];
  if (!isObj(s)) return { ok: false, errors: ['Einstellungen sind ungültig.'] };
  if (s.browser !== undefined) {
    if (!isObj(s.browser)) errors.push('Browser-Einstellung ist ungültig.');
    else {
      if (s.browser.mode !== undefined && !['default', 'custom'].includes(s.browser.mode)) errors.push('Browser-Modus ist ungültig.');
      optStr(s.browser, 'path', 500, errors, 'Browser-Pfad');
      optStr(s.browser, 'label', 120, errors, 'Browser-Name');
      // Profilordner des Browsers („Profile 1“); leer heißt eigenes Profil.
      if (s.browser.profile !== undefined && s.browser.profile !== '' && !(typeof s.browser.profile === 'string' && /^[A-Za-z][A-Za-z0-9 _-]{0,39}$/.test(s.browser.profile))) {
        errors.push('Browser-Profil ist ungültig.');
      }
    }
  }
  if (s.onboarding !== undefined && !isObj(s.onboarding)) errors.push('Onboarding ist ungültig.');
  if (s.llm !== undefined) {
    if (!isObj(s.llm)) errors.push('KI-Einstellung ist ungültig.');
    else {
      if (s.llm.provider !== undefined && !PROVIDERS.includes(s.llm.provider)) errors.push('Unbekannter KI-Anbieter.');
      ['model', 'visionModel'].forEach((k) => optStr(s.llm, k, 120, errors));
      optStr(s.llm, 'apiKey', 500, errors, 'API-Key');
      ['ollamaUrl', 'baseUrl'].forEach((k) => {
        if (s.llm[k] != null && s.llm[k] !== '' && !isHttpUrl(s.llm[k])) errors.push(`${k} muss eine http(s)-Adresse sein.`);
      });
      if (s.llm.explainEnabled !== undefined && typeof s.llm.explainEnabled !== 'boolean') errors.push('explainEnabled muss ja oder nein sein.');
    }
  }
  if (s.haul !== undefined) checkHaulSettings(s.haul, errors);
  if (s.share !== undefined) {
    if (!isObj(s.share)) errors.push('Teilen-Einstellung ist ungültig.');
    else {
      const { affCode, inviteUrl } = s.share;
      if (affCode != null && affCode !== '' && !AFF_CODE.test(String(affCode))) errors.push('Der Affiliate-Code ist ungültig.');
      if (inviteUrl != null && inviteUrl !== '' && !isHttpUrl(inviteUrl)) errors.push('Der Einladungslink muss eine http(s)-Adresse sein.');
    }
  }
  return { ok: errors.length === 0, errors };
}
