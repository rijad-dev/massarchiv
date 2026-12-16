// Ersatzquelle für Promi-Fotos: Wikimedia Commons, wenn der eigene Pool für
// einen Post nichts mehr hergibt.
//
// 1. Person über Wikidata finden: erster Treffer, der ein Mensch ist (P31 = Q5),
//    mit seiner Commons-Kategorie (P373 oder Sitelink).
// 2. Fotos der Kategorie, bei zu wenigen auch aus Unterkategorien mit dem
//    Namen der Person (Sammelkategorien wie „… by year“ eine Ebene tiefer): nur
//    JPEG/PNG im Hoch- oder Quadratformat, groß genug, mit freier Lizenz (CC0, Public Domain,
//    CC BY, CC BY-SA), ohne Unterschriften, Wachsfiguren, Gemälde und Ähnliches.
// 3. Laden nur von upload.wikimedia.org oder thumb.wikimedia.org (Vorschauen)
//    in der Standardbreite 1280 px; andere Breiten lehnt Wikimedia mit 429 ab.
//
// Feste Ziele, keine Weiterleitungen, 10 s, Antworten höchstens 2 MB. Der
// User-Agent nennt keine Person, keine Mail und kein Projekt.

import { fetchImage } from '../wishlist/sources.js';

export const THUMB_WIDTH = 1280;
const WIKIDATA = 'https://www.wikidata.org/w/api.php';
const COMMONS = 'https://commons.wikimedia.org/w/api.php';
const USER_AGENT = 'LocalSlideTool/1.0 (single-user desktop app)';
const MAX_JSON = 2 * 1024 * 1024;
const TIMEOUT_MS = 10_000;
const MIN_HEIGHT = 1200;
const MIN_RATIO = 1; // Hoch- oder Quadratformat; zu breite Freisteller fallen danach weg.
const ENOUGH = 10;
const MAX_SUBCATS = 3;
const MAX_CANDIDATES = 300;
const MIMES = new Set(['image/jpeg', 'image/png']);
const LICENSE_OK = /^(cc0|cc-zero|public domain|pd\b|pd-|cc[- ]by(-sa)?[- ]\d)/i;
const FILE_SKIP = /signature|autograph|unterschrift|wax|statue|sculpture|\bbust\b|painting|drawing|caricature|cartoon|illustration|mural|graffiti|grave|tomb|poster|stamp|logo/i;
const IMAGE_HOSTS = new Set(['upload.wikimedia.org', 'thumb.wikimedia.org']);
const CONTAINER = /\sby\s/i;
const MAX_CONTAINERS = 2;
const SUBCAT_SKIP = /signature|autograph|wax|statue|sculpture|\bbust\b|painting|drawing|caricature|cartoon|grave|tomb|poster|stamp|coin|logo|mural|graffiti|\bmaps?\b|house|family|award|\b(films|albums|songs|works|books|videos|audio)\b/i;

export class WikimediaError extends Error {
  constructor(message, status = 502) {
    super(message);
    this.status = status;
  }
}

const ENTITIES = { nbsp: ' ', quot: '"', apos: "'", lt: '<', gt: '>' };

// Urheberangaben kommen als HTML; für die Beschreibung reicht Text.
export function stripHtml(html) {
  return String(html ?? '')
    .replace(/<[^>]*>/g, ' ')
    .replace(/&(nbsp|quot|apos|lt|gt);|&#0*39;/g, (m, name) => ENTITIES[name] ?? "'")
    .replace(/&amp;/g, '&')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 200);
}

function shuffle(list, random) {
  const out = [...list];
  for (let i = out.length - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1));
    [out[i], out[j]] = [out[j], out[i]];
  }
  return out;
}

function isImageUrl(url) {
  try {
    const u = new URL(String(url ?? ''));
    return u.protocol === 'https:' && IMAGE_HOSTS.has(u.hostname) && !u.port && !u.username && !u.password;
  } catch {
    return false;
  }
}

function toCandidate(page) {
  const info = page?.imageinfo?.[0];
  if (!info || !MIMES.has(info.mime)) return null;
  const width = Number(info.width);
  const height = Number(info.height);
  if (!(height >= MIN_HEIGHT && height >= MIN_RATIO * width)) return null;
  const license = String(info.extmetadata?.LicenseShortName?.value ?? '').trim();
  if (!LICENSE_OK.test(license)) return null;
  const title = String(page.title ?? '');
  if (FILE_SKIP.test(title)) return null;
  const thumb = info.thumburl || info.url;
  if (!isImageUrl(thumb)) return null;
  return {
    pageid: Number(page.pageid),
    title,
    width,
    height,
    thumb,
    pageUrl: String(info.descriptionurl ?? ''),
    license,
    licenseUrl: String(info.extmetadata?.LicenseUrl?.value ?? ''),
    artist: stripHtml(info.extmetadata?.Artist?.value),
  };
}

export function createWikimedia({ fetchImpl = fetch, random = Math.random } = {}) {
  async function getJson(base, params) {
    const url = `${base}?${new URLSearchParams({ format: 'json', formatversion: '2', ...params })}`;
    let response;
    try {
      response = await fetchImpl(url, {
        redirect: 'error',
        headers: { 'User-Agent': USER_AGENT, Accept: 'application/json' },
        signal: AbortSignal.timeout(TIMEOUT_MS),
      });
    } catch (error) {
      throw new WikimediaError(error?.name === 'TimeoutError' ? 'Wikimedia antwortet gerade nicht.' : 'Wikimedia ist nicht erreichbar.', 504);
    }
    if (!response.ok) throw new WikimediaError(`Wikimedia antwortete mit ${response.status}.`, 502);
    const text = await response.text();
    if (text.length > MAX_JSON) throw new WikimediaError('Antwort von Wikimedia ist zu groß.', 502);
    try {
      return JSON.parse(text);
    } catch {
      throw new WikimediaError('Wikimedia lieferte keine lesbaren Daten.', 502);
    }
  }

  async function lookupPerson(name) {
    const search = await getJson(WIKIDATA, { action: 'wbsearchentities', search: String(name ?? '').slice(0, 80), language: 'de', uselang: 'de', type: 'item', limit: '7' });
    const ids = (search?.search ?? []).map((s) => s?.id).filter((id) => /^Q\d+$/.test(String(id ?? ''))).slice(0, 7);
    if (!ids.length) return { state: 'nicht-gefunden' };
    const data = await getJson(WIKIDATA, { action: 'wbgetentities', ids: ids.join('|'), props: 'claims|labels|descriptions|sitelinks', languages: 'de|en', sitefilter: 'commonswiki' });
    for (const id of ids) {
      const e = data?.entities?.[id];
      if (!(e?.claims?.P31 ?? []).some((c) => c?.mainsnak?.datavalue?.value?.id === 'Q5')) continue;
      const p373 = e.claims?.P373?.[0]?.mainsnak?.datavalue?.value;
      const site = e.sitelinks?.commonswiki?.title;
      const category = typeof p373 === 'string' && p373 ? p373 : typeof site === 'string' && site.startsWith('Category:') ? site.slice(9) : null;
      const label = String(e.labels?.de?.value ?? e.labels?.en?.value ?? name).slice(0, 120);
      const description = String(e.descriptions?.de?.value ?? e.descriptions?.en?.value ?? '').slice(0, 200);
      return category ? { state: 'gefunden', qid: id, label, description, category } : { state: 'ohne-kategorie', qid: id, label, description };
    }
    return { state: 'nicht-gefunden' };
  }

  async function filesOf(category) {
    const data = await getJson(COMMONS, {
      action: 'query',
      generator: 'categorymembers',
      gcmtitle: `Category:${category}`,
      gcmtype: 'file',
      gcmlimit: '100',
      prop: 'imageinfo',
      iiprop: 'url|size|mime|extmetadata',
      iiurlwidth: String(THUMB_WIDTH),
      iiextmetadatafilter: 'LicenseShortName|LicenseUrl|Artist',
    });
    return (data?.query?.pages ?? []).map(toCandidate).filter(Boolean);
  }

  async function listCandidates(category) {
    const seen = new Set();
    const add = (list, more) => {
      for (const c of more) if (!seen.has(c.pageid)) { seen.add(c.pageid); list.push(c); }
      return list;
    };
    const list = add([], await filesOf(category));
    if (list.length < ENOUGH) {
      // Nur Unterkategorien mit dem Namen der Person (keine Filme, Alben oder
      // Ähnliches); Sammelkategorien („… by year“) eine Ebene tiefer, neuere
      // Jahre zuerst.
      const own = (t) => t.toLowerCase().includes(String(category).toLowerCase());
      const subcats = async (cat) => {
        const subs = await getJson(COMMONS, { action: 'query', list: 'categorymembers', cmtitle: `Category:${cat}`, cmtype: 'subcat', cmlimit: '50' });
        return (subs?.query?.categorymembers ?? [])
          .map((x) => x?.title)
          .filter((t) => typeof t === 'string' && t.startsWith('Category:') && !SUBCAT_SKIP.test(t) && own(t));
      };
      const first = await subcats(category);
      const leaves = first.filter((t) => !CONTAINER.test(t));
      for (const c of first.filter((t) => CONTAINER.test(t)).slice(0, MAX_CONTAINERS)) {
        leaves.push(...(await subcats(c.slice(9))).filter((t) => !CONTAINER.test(t)));
      }
      const year = (t) => Number(t.match(/\b(19|20)\d{2}\b/)?.[0] ?? 0);
      const ordered = [...shuffle(leaves.filter((t) => year(t) >= 2010), random), ...shuffle(leaves.filter((t) => year(t) < 2010), random)];
      for (const t of ordered.slice(0, MAX_SUBCATS)) add(list, await filesOf(t.slice(9)));
    }
    return list.slice(0, MAX_CANDIDATES);
  }

  // Bekannte (benutzte, verworfene) Dateien fallen weg. Hohe, ungeschnittene
  // Fotos zuerst; unter den besten fünf entscheidet der Zufall.
  function pickOrder(candidates, known = new Set()) {
    const score = (c) => (c.height >= 1.4 * c.width ? 2 : 0) + (/cropped/i.test(c.title) ? 0 : 1) + Math.min(c.height, 4000) / 4000;
    const sorted = (candidates ?? []).filter((c) => !known.has(c.pageid)).sort((a, b) => score(b) - score(a));
    return [...shuffle(sorted.slice(0, 5), random), ...sorted.slice(5)];
  }

  async function download(candidate) {
    if (!isImageUrl(candidate?.thumb)) throw new WikimediaError('Fotos kommen nur von upload.wikimedia.org oder thumb.wikimedia.org.', 400);
    return fetchImage(candidate.thumb, { fetchImpl });
  }

  return { lookupPerson, listCandidates, pickOrder, download };
}
