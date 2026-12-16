// Schnittstelle der Maßarchiv-Browser-Erweiterung. Nur sie darf hier
// schreiben (server/security.js). Ping und Stand zeigen, ob sie verbunden ist;
// /ext/page übernimmt die offene Seite auf die Wunschliste. Yupoo und Weidian
// liest der Server selbst, alle anderen Seiten bringen ihre Fotos mit
// (Base64, geprüft auf JPEG, PNG oder WebP, mit festen Grenzen). /ext/doppel
// nimmt die Bildanzahl aus einem doppel.fit-Tab an.

import path from 'node:path';
import express from 'express';
import { EXTENSION_ID, EXTENSION_ORIGIN, EXT_LIMITS } from '../../shared/extension.js';
import { sniffImageType } from '../uploads.js';
import { classifyLink } from '../wishlist/resolve.js';
import { doppelUrl, readDoppelReport } from '../../shared/doppel.js';
import { send, badRequest } from './respond.js';

const BASE64 = /^[A-Za-z0-9+/]+={0,2}$/;

function httpUrl(value) {
  if (typeof value !== 'string' || !value || value.length > EXT_LIMITS.url) return null;
  try {
    const u = new URL(value);
    return (u.protocol === 'https:' || u.protocol === 'http:') && !u.username && !u.password ? u.toString() : null;
  } catch {
    return null;
  }
}

function decodeImage(data, maxBytes) {
  if (typeof data !== 'string' || !data || data.length > Math.ceil(maxBytes / 3) * 4 + 4 || !BASE64.test(data)) throw badRequest('Ein Bild ist ungültig oder zu groß.');
  const buffer = Buffer.from(data, 'base64');
  if (buffer.length > maxBytes) throw badRequest('Ein Bild ist zu groß.');
  const type = sniffImageType(buffer);
  if (!type) throw badRequest('Nur JPEG, PNG oder WebP sind erlaubt.');
  return { buffer, type };
}

export function extRouter({ importer, store = null, root, version, now = () => new Date().toISOString() }) {
  const r = express.Router();
  let lastSeen = null;

  r.get('/ext/ping', (req, res) => {
    if (req.headers.origin === EXTENSION_ORIGIN) lastSeen = now();
    res.set('Cache-Control', 'no-store').json({ ok: true, app: 'massarchiv', version });
  });

  r.get('/ext/status', (req, res) => {
    res.set('Cache-Control', 'no-store').json({ lastSeen, extensionId: EXTENSION_ID, folder: path.join(root, 'extension') });
  });

  r.post('/ext/page', send(async (req) => {
    const body = req.body ?? {};
    const url = httpUrl(body.url);
    if (!url) throw badRequest('Die Seite braucht eine http(s)-Adresse.');
    const title = typeof body.title === 'string' ? body.title.trim() : '';
    const text = typeof body.text === 'string' ? body.text : '';
    if (title.length > EXT_LIMITS.title || text.length > EXT_LIMITS.text) throw badRequest('Titel oder Text sind zu lang.');
    const hit = classifyLink(url);
    if (hit && (hit.kind === 'yupoo' || hit.shop === 'weidian')) return importer.startFromLink(url);
    const list = Array.isArray(body.images) ? body.images : [];
    if (!list.length) throw badRequest('Auf der Seite wurden keine Bilder gewählt.');
    if (list.length > EXT_LIMITS.images) throw badRequest(`Höchstens ${EXT_LIMITS.images} Bilder.`);
    const images = list.map((i) => ({
      image: decodeImage(i?.data, EXT_LIMITS.imageBytes),
      thumb: i?.thumb ? decodeImage(i.thumb, EXT_LIMITS.thumbBytes) : null,
    }));
    return importer.startFromPage({ url, title, text, images });
  }));

  // Bildanzahl aus einem doppel.fit-Tab, den Maßarchiv im Browser geöffnet
  // hat. Gilt für jedes Teil der Wunschliste mit diesem Shop-Artikel.
  r.post('/ext/doppel', send(async (req) => {
    const report = readDoppelReport(req.body);
    if (!report) throw badRequest('Ungültige Meldung von doppel.fit.');
    if (!store) return { updated: 0 };
    const at = now();
    const matches = (await store.getHistory()).filter((h) => doppelUrl(h.links) === report.url);
    for (const h of matches) await store.saveHistoryEntry({ ...h, doppel: { count: report.count, at } });
    return { updated: matches.length };
  }));

  return r;
}
