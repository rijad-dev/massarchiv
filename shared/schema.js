// Validierung an der Grenze: Was der Server speichert, muss diesen Prüfungen
// standhalten. Fehlertexte auf Deutsch, damit die Oberfläche sie zeigen kann.

import { CATEGORIES } from './categories.js';
import { regionsFor } from './fit/feedback.js';

const ID = /^[A-Za-z0-9_-]{1,64}$/;
const ISO = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}/;
const UPLOAD_URL = /^\/uploads\/[A-Za-z0-9_.-]+$/;
const PROVIDERS = ['ollama', 'anthropic', 'openai', 'gemini'];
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
    else if (images.some((i) => !isObj(i) || !UPLOAD_URL.test(String(i.url)))) errors.push('Jedes Bild braucht eine gültige Upload-Adresse.');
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
  return { ok: errors.length === 0, errors };
}

export function validateHistoryEntry(h) {
  const errors = [];
  if (!isObj(h)) return { ok: false, errors: ['Verlaufseintrag fehlt.'] };
  if (!ID.test(String(h.id ?? ''))) errors.push('Der Verlaufseintrag braucht eine gültige id.');
  if (!ISO.test(String(h.date ?? ''))) errors.push('Der Verlaufseintrag braucht ein Datum.');
  if (!CATEGORIES.includes(h.category)) errors.push('Unbekannte Kategorie.');
  optStr(h, 'brand', 200, errors, 'Marke');
  optStr(h, 'name', 200, errors, 'Produktname');
  optStr(h, 'material', 500, errors, 'Material');
  optStr(h, 'productNote', 4000, errors, 'Notiz');
  checkLinks(h.links, errors);
  checkImages(h.images, h.thumbnail, errors);
  validateChart(h.chart, errors);
  if (h.check !== undefined && h.check !== null && !isObj(h.check)) errors.push('check ist ungültig.');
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
  return { ok: errors.length === 0, errors };
}
