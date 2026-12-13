// Schnittstelle der Maßarchiv-Browser-Erweiterung. Nur sie darf hier
// schreiben (server/security.js). Ping und Stand zeigen, ob sie verbunden ist;
// /ext/page übernimmt die offene Seite auf die Wunschliste. Yupoo und Weidian
// liest der Server selbst, alle anderen Seiten bringen ihre Fotos mit
// (Base64, geprüft auf JPEG, PNG oder WebP, mit festen Grenzen).

import path from 'node:path';
import express from 'express';
import { EXTENSION_ID, EXTENSION_ORIGIN, EXT_LIMITS } from '../../shared/extension.js';
import { sniffImageType } from '../uploads.js';
import { classifyLink } from '../wishlist/resolve.js';

const BASE64 = /^[A-Za-z0-9+/]+={0,2}$/;

const send = (fn) => async (req, res) => {
  try {
    res.json(await fn(req, res));
  } catch (error) {
    const status = Number.isInteger(error.status) && error.status >= 400 && error.status < 600 ? error.status : 500;
    if (status === 500) console.error(error);
    if (!res.headersSent) res.status(status).json({ error: error.message, ...(error.details ?? {}) });
  }
};

const bad = (message) => Object.assign(new Error(message), { status: 400 });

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
  if (typeof data !== 'string' || !data || data.length > Math.ceil(maxBytes / 3) * 4 + 4 || !BASE64.test(data)) throw bad('Ein Bild ist ungültig oder zu groß.');
  const buffer = Buffer.from(data, 'base64');
  if (buffer.length > maxBytes) throw bad('Ein Bild ist zu groß.');
  const type = sniffImageType(buffer);
  if (!type) throw bad('Nur JPEG, PNG oder WebP sind erlaubt.');
  return { buffer, type };
}

export function extRouter({ importer, root, version, now = () => new Date().toISOString() }) {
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
    if (!url) throw bad('Die Seite braucht eine http(s)-Adresse.');
    const title = typeof body.title === 'string' ? body.title.trim() : '';
    const text = typeof body.text === 'string' ? body.text : '';
    if (title.length > EXT_LIMITS.title || text.length > EXT_LIMITS.text) throw bad('Titel oder Text sind zu lang.');
    const hit = classifyLink(url);
    if (hit && (hit.kind === 'yupoo' || hit.shop === 'weidian')) return importer.startFromLink(url);
    const list = Array.isArray(body.images) ? body.images : [];
    if (!list.length) throw bad('Auf der Seite wurden keine Bilder gewählt.');
    if (list.length > EXT_LIMITS.images) throw bad(`Höchstens ${EXT_LIMITS.images} Bilder.`);
    const images = list.map((i) => ({
      image: decodeImage(i?.data, EXT_LIMITS.imageBytes),
      thumb: i?.thumb ? decodeImage(i.thumb, EXT_LIMITS.thumbBytes) : null,
    }));
    return importer.startFromPage({ url, title, text, images });
  }));

  return r;
}
