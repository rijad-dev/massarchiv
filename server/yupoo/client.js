// Abrufe bei Yupoo. Nur Seller-Seiten (<seller>.x.yupoo.com) und Fotos
// (photo.yupoo.com) sind erlaubt; jede Weiterleitung wird neu geprüft, damit
// der lokale Server nie zum offenen Proxy wird. Fotos liefert Yupoo nur mit
// eigenem Referer aus.
//
// Zwischengespeichert wird, damit Zurück/Vor schnell geht und Yupoo nicht
// unnötig oft gefragt wird: Listen eine Minute, Albumseiten zehn Minuten (sie
// ändern sich kaum), Fotos und Gestaltung auf der Platte (diskCache). Fragen
// mehrere zugleich nach demselben Foto, geht nur ein Abruf raus.

import { isYupooPhotoUrl, albumIdOf } from '../../shared/yupoo.js';
import { sniffImageType } from '../uploads.js';

const USER_AGENT = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36';
const LABEL = /^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/;
const RESERVED = new Set(['www', 'help', 'm', 'api', 's', 'photo', 'h5', 'x', 'pic', 'static']);
const MAX_HTML = 6 * 1024 * 1024;
const MAX_PHOTO = 10 * 1024 * 1024;
const MAX_REDIRECTS = 3;
const TIMEOUT_MS = 20_000;
const MAX_ASSET = 5 * 1024 * 1024;
const MIME = { jpg: 'image/jpeg', png: 'image/png', webp: 'image/webp' };
// An einen laufenden Seitenabruf hängt sich nur, wer kurz danach kommt.
const PAGE_JOIN_MS = 3_000;
// Was Yupoos Gestaltung braucht: Stylesheets, Schriften, Symbole.
const ASSET_TYPES = /^(text\/css|font\/[a-z0-9.+-]+|application\/(font-woff2?|x-font-[a-z]+|vnd\.ms-fontobject|octet-stream)|image\/(png|jpeg|gif|webp|svg\+xml|x-icon|vnd\.microsoft\.icon))$/;

export class YupooError extends Error {
  constructor(message, status = 502) {
    super(message);
    this.status = status;
  }
}

const BLOCKED = () => new YupooError('Yupoo blockt gerade kurz. Gleich noch einmal versuchen.', 503);

// Liefert die URL, wenn sie eine erlaubte Seller-Seite ist, sonst null.
export function allowedPageUrl(input) {
  let u;
  try {
    u = new URL(input);
  } catch {
    return null;
  }
  if (u.protocol === 'http:') u.protocol = 'https:';
  if (u.protocol !== 'https:' || u.username || u.password || u.port) return null;
  const m = u.hostname.toLowerCase().match(/^([a-z0-9-]+)\.x\.yupoo\.com$/);
  if (!m || !LABEL.test(m[1]) || RESERVED.has(m[1])) return null;
  u.hash = '';
  return u;
}

// Yupoos Gestaltung liegt auf s.yupoo.com und kommt wie die Fotos nur mit
// eigenem Referer.
export function isYupooAssetUrl(input) {
  try {
    const u = new URL(input);
    return u.protocol === 'https:' && u.hostname === 's.yupoo.com' && !u.port && !u.username && !u.password;
  } catch {
    return false;
  }
}

function limiter(max) {
  let active = 0;
  const queue = [];
  const next = () => {
    if (active >= max || !queue.length) return;
    active++;
    const { fn, resolve, reject } = queue.shift();
    fn().then(resolve, reject).finally(() => {
      active--;
      next();
    });
  };
  return (fn) => new Promise((resolve, reject) => {
    queue.push({ fn, resolve, reject });
    next();
  });
}

async function readLimited(response, max) {
  const buffer = Buffer.from(await response.arrayBuffer());
  if (buffer.length > max) throw new YupooError('Antwort von Yupoo ist zu groß.', 502);
  return buffer;
}

export function createYupooClient({ fetchImpl = fetch, now = Date.now, pageTtlMs = 60_000, albumTtlMs = 10 * 60_000, diskCache = null } = {}) {
  const pages = limiter(2);
  const photos = limiter(6);
  const cache = new Map();
  const inflight = new Map();

  // Ein Abruf pro Adresse, solange er läuft. joinMs: nur an Abrufe anhängen,
  // die gerade erst begonnen haben (sonst wartet „Neu laden“ auf einen
  // hängenden Abruf, statt neu zu fragen).
  const once = (key, fn, joinMs = Infinity) => {
    const hit = inflight.get(key);
    if (hit && now() - hit.at < joinMs) return hit.p;
    const p = fn().finally(() => {
      if (inflight.get(key)?.p === p) inflight.delete(key);
    });
    inflight.set(key, { p, at: now() });
    return p;
  };
  // Schreibt im Hintergrund; die Antwort wartet nie auf die Platte.
  const remember = (key, entry) => {
    diskCache?.set(key, entry).catch(() => {});
  };

  async function request(url, headers) {
    try {
      return await fetchImpl(url, { headers, redirect: 'manual', signal: AbortSignal.timeout(TIMEOUT_MS) });
    } catch (error) {
      if (error?.name === 'TimeoutError') throw new YupooError('Yupoo antwortet gerade nicht.', 504);
      throw new YupooError('Yupoo ist nicht erreichbar.', 502);
    }
  }

  async function fetchPage(start) {
    let url = start;
    for (let hop = 0; hop <= MAX_REDIRECTS; hop++) {
      const response = await request(url.toString(), {
        'User-Agent': USER_AGENT,
        Accept: 'text/html,application/xhtml+xml',
        'Accept-Language': 'en-US,en;q=0.9',
        Cookie: 'language=en',
      });
      if ([301, 302, 303, 307, 308].includes(response.status)) {
        const location = response.headers.get('location');
        const nextUrl = location ? allowedPageUrl(new URL(location, url).toString()) : null;
        if (!nextUrl) throw new YupooError('Yupoo leitet auf eine fremde Seite weiter.', 502);
        url = nextUrl;
        continue;
      }
      if (response.status === 404) throw new YupooError('Diese Seite gibt es bei Yupoo nicht (mehr).', 404);
      if (response.status === 403 || response.status === 429 || response.status === 567 || response.status >= 500) throw BLOCKED();
      if (!response.ok) throw new YupooError(`Yupoo antwortete mit ${response.status}.`, 502);
      const type = response.headers.get('content-type') ?? '';
      if (!type.includes('text/html')) throw new YupooError('Yupoo lieferte keine Seite.', 502);
      return { url: url.toString(), html: (await readLimited(response, MAX_HTML)).toString('utf8') };
    }
    throw new YupooError('Zu viele Weiterleitungen bei Yupoo.', 502);
  }

  async function getPage(input) {
    const url = allowedPageUrl(input);
    if (!url) throw new YupooError('Nur Yupoo-Seller-Seiten können geöffnet werden.', 400);
    const key = url.toString();
    const ttl = albumIdOf(url.pathname) ? albumTtlMs : pageTtlMs;
    const hit = cache.get(key);
    if (hit && now() - hit.at < ttl) return hit.page;
    const page = await once(`page:${key}`, () => pages(() => fetchPage(url)), PAGE_JOIN_MS);
    cache.delete(key);
    cache.set(key, { at: now(), page });
    if (cache.size > 120) cache.delete(cache.keys().next().value);
    return page;
  }

  // Von der Platte zählt nur, was die ersten Bytes als Bild ausweisen.
  async function photoFromDisk(input) {
    const hit = diskCache ? await diskCache.get(input) : null;
    const type = hit ? sniffImageType(hit.buffer) : null;
    return type ? { buffer: hit.buffer, type, mime: MIME[type] } : null;
  }

  async function getPhoto(input) {
    if (!isYupooPhotoUrl(input)) throw new YupooError('Nur Yupoo-Fotos können geladen werden.', 400);
    return once(`photo:${input}`, async () => {
      const stored = await photoFromDisk(input);
      if (stored) return stored;
      const photo = await photos(async () => {
        const response = await request(input, { 'User-Agent': USER_AGENT, Referer: 'https://x.yupoo.com/', Accept: 'image/avif,image/webp,image/*,*/*;q=0.8' });
        if (response.status === 404) throw new YupooError('Foto gibt es nicht mehr.', 404);
        if (!response.ok) throw BLOCKED();
        const buffer = await readLimited(response, MAX_PHOTO);
        const type = sniffImageType(buffer);
        if (!type) throw BLOCKED();
        return { buffer, type, mime: MIME[type] };
      });
      remember(input, { type: photo.mime, buffer: photo.buffer });
      return photo;
    });
  }

  const assets = new Map();
  async function getAsset(input) {
    if (!isYupooAssetUrl(input)) throw new YupooError('Nur Yupoo-Gestaltung kann geladen werden.', 400);
    const hit = assets.get(input);
    if (hit && now() - hit.at < 10 * 60_000) return hit.asset;
    const asset = await once(`asset:${input}`, async () => {
      const stored = diskCache ? await diskCache.get(input) : null;
      if (stored && ASSET_TYPES.test(stored.type)) return { buffer: stored.buffer, type: stored.type };
      const fresh = await photos(async () => {
        const response = await request(input, { 'User-Agent': USER_AGENT, Referer: 'https://x.yupoo.com/', Accept: '*/*' });
        if (response.status === 404) throw new YupooError('Datei gibt es bei Yupoo nicht.', 404);
        if (!response.ok) throw BLOCKED();
        const type = String(response.headers.get('content-type') ?? '').split(';')[0].trim().toLowerCase();
        if (!ASSET_TYPES.test(type)) throw new YupooError('Unerwarteter Dateityp von Yupoo.', 502);
        return { buffer: await readLimited(response, MAX_ASSET), type };
      });
      remember(input, fresh);
      return fresh;
    });
    assets.set(input, { at: now(), asset });
    if (assets.size > 40) assets.delete(assets.keys().next().value);
    return asset;
  }

  return { getPage, getPhoto, getAsset };
}
