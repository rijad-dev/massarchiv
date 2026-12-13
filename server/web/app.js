// Server der Leinwand: eigener Port und damit eigene Herkunft. Er kennt
// keine Daten der App, nimmt nur lesende Anfragen an und liefert Yupoo-Seiten
// umgeschrieben (/y/<seller>/…), Yupoo-Fotos (/img?u=…) und Yupoos
// Gestaltung (/s?u=…) aus.

import crypto from 'node:crypto';
import express from 'express';
import { rewritePage, rewriteCss, errorPage, BRIDGE_HASH } from './rewrite.js';

const LABEL = /^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/;
const KEY = /^[0-9a-f]{32}$/;

// Schlüssel zeitkonstant vergleichen.
function sameKey(given, key) {
  const a = Buffer.from(String(given ?? ''));
  const b = Buffer.from(key);
  return a.length === b.length && crypto.timingSafeEqual(a, b);
}

// Den Schlüssel aus der Anfrage nehmen, bevor sie zu Yupoo geht. Der Rest
// der Abfrage bleibt Zeichen für Zeichen erhalten.
function withoutKey(originalUrl) {
  const q = originalUrl.indexOf('?');
  if (q < 0) return originalUrl;
  const rest = originalUrl.slice(q + 1).split('&').filter((p) => p && !/^k(=|$)/.test(p)).join('&');
  return rest ? `${originalUrl.slice(0, q)}?${rest}` : originalUrl.slice(0, q);
}

export function cspFor(appOrigins) {
  return [
    "default-src 'none'",
    "img-src 'self' data:",
    "style-src 'self' 'unsafe-inline'",
    "font-src 'self' data:",
    `script-src '${BRIDGE_HASH}'`,
    "form-action 'self'",
    "base-uri 'none'",
    `frame-ancestors ${appOrigins.join(' ')}`,
  ].join('; ');
}

// key: Geheimnis des laufenden Servers (32 Hex-Zeichen). Ohne ihn liefert
// die Leinwand nichts; die App bekommt ihn über /api/web-origin.
export function createWebApp({ client, getWebPort, getAppOrigins, key }) {
  if (!KEY.test(String(key ?? ''))) throw new Error('Der Leinwand-Server braucht einen Schlüssel.');
  const app = express();
  app.disable('x-powered-by');
  app.set('etag', false);

  app.use((req, res, next) => {
    const port = getWebPort();
    const allowed = new Set([`127.0.0.1:${port}`, `localhost:${port}`]);
    if (!allowed.has(String(req.headers.host ?? '').toLowerCase())) return res.status(403).type('text').send('Nur lokal erreichbar.');
    if (req.method !== 'GET' && req.method !== 'HEAD') return res.status(405).type('text').send('Hier wird nur gelesen.');
    res.set({ 'Referrer-Policy': 'no-referrer', 'X-Content-Type-Options': 'nosniff', 'Cross-Origin-Resource-Policy': 'cross-origin' });
    if (!sameKey(req.query.k, key)) return res.status(403).type('text').send('Nicht erlaubt.');
    return next();
  });

  // Die App darf Fotos per CORS lesen (die Bildansicht biegt sie per WebGL),
  // andere Herkünfte nicht.
  app.get('/img', async (req, res) => {
    res.vary('Origin');
    const origin = req.headers.origin;
    if (origin && getAppOrigins().includes(origin)) res.set('Access-Control-Allow-Origin', origin);
    try {
      const photo = await client.getPhoto(String(req.query.u ?? ''));
      res.set({ 'Content-Type': photo.mime, 'Cache-Control': 'public, max-age=604800, immutable' });
      res.send(photo.buffer);
    } catch (error) {
      res.status(error.status ?? 502).type('text').send(error.message);
    }
  });

  // Yupoos Gestaltung. Dateien laufen in einer Sandbox (ein SVG mit Skript
  // kann so auch direkt aufgerufen nichts ausführen).
  app.get('/s', async (req, res) => {
    const url = String(req.query.u ?? '');
    try {
      const asset = await client.getAsset(url);
      res.set({ 'Cache-Control': 'public, max-age=604800, immutable', 'Content-Security-Policy': "default-src 'none'; style-src 'unsafe-inline'; sandbox" });
      if (asset.type === 'text/css') return res.type('text/css').send(rewriteCss(asset.buffer.toString('utf8'), url, key));
      return res.type(asset.type).send(asset.buffer);
    } catch (error) {
      return res.status(error.status ?? 502).type('text').send(error.message);
    }
  });

  app.get(/^\/y\/([^/]+)(\/.*)?$/, async (req, res) => {
    res.set({ 'Content-Security-Policy': cspFor(getAppOrigins()), 'Cache-Control': 'no-store' });
    res.type('html');
    const seller = String(req.params[0]).toLowerCase();
    if (!LABEL.test(seller)) return res.status(400).send(errorPage('Das ist kein Yupoo-Seller.'));
    const raw = withoutKey(req.originalUrl);
    const rest = raw.slice(`/y/${req.params[0]}`.length) || '/';
    const target = `https://${seller}.x.yupoo.com${rest.startsWith('/') ? rest : `/${rest}`}`;
    try {
      const page = await client.getPage(target);
      return res.send(rewritePage(page.html, { pageUrl: page.url, key }).html);
    } catch (error) {
      return res.status(error.status ?? 502).send(errorPage(error.message, { url: target, seller }));
    }
  });

  app.use((req, res) => res.status(404).type('text').send('Nicht gefunden.'));
  return app;
}
