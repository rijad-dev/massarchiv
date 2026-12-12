// Server der Leinwand: eigener Port und damit eigene Herkunft. Er kennt
// keine Daten der App, nimmt nur lesende Anfragen an und liefert Yupoo-Seiten
// umgeschrieben (/y/<seller>/…), Yupoo-Fotos (/img?u=…) und Yupoos
// Gestaltung (/s?u=…) aus.

import express from 'express';
import { rewritePage, rewriteCss, errorPage, BRIDGE_HASH } from './rewrite.js';

const LABEL = /^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/;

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

export function createWebApp({ client, getWebPort, getAppOrigins }) {
  const app = express();
  app.disable('x-powered-by');
  app.set('etag', false);

  app.use((req, res, next) => {
    const port = getWebPort();
    const allowed = new Set([`127.0.0.1:${port}`, `localhost:${port}`]);
    if (!allowed.has(String(req.headers.host ?? '').toLowerCase())) return res.status(403).type('text').send('Nur lokal erreichbar.');
    if (req.method !== 'GET' && req.method !== 'HEAD') return res.status(405).type('text').send('Hier wird nur gelesen.');
    res.set({ 'Referrer-Policy': 'no-referrer', 'X-Content-Type-Options': 'nosniff', 'Cross-Origin-Resource-Policy': 'cross-origin' });
    return next();
  });

  app.get('/img', async (req, res) => {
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
      if (asset.type === 'text/css') return res.type('text/css').send(rewriteCss(asset.buffer.toString('utf8'), url));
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
    const raw = req.originalUrl;
    const rest = raw.slice(`/y/${req.params[0]}`.length) || '/';
    const target = `https://${seller}.x.yupoo.com${rest.startsWith('/') ? rest : `/${rest}`}`;
    try {
      const page = await client.getPage(target);
      return res.send(rewritePage(page.html, { pageUrl: page.url }).html);
    } catch (error) {
      return res.status(error.status ?? 502).send(errorPage(error.message, { url: target, seller }));
    }
  });

  app.use((req, res) => res.status(404).type('text').send('Nicht gefunden.'));
  return app;
}
