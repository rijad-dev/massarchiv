import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { createWebApp } from '../../server/web/app.js';
import { YupooError } from '../../server/yupoo/client.js';
import { rawRequest } from './helpers.js';

const JPEG = Buffer.from([0xff, 0xd8, 0xff, 0xe0, 1, 2, 3]);
const APP_ORIGINS = ['http://localhost:4320', 'http://127.0.0.1:4320'];

let server;
let port;
let calls;

beforeEach(async () => {
  calls = [];
  const client = {
    async getPage(url) {
      calls.push(url);
      if (url.includes('/kaputt')) throw new YupooError('Yupoo blockt gerade kurz. Gleich noch einmal versuchen.', 503);
      return { url, html: '<html><head><title>Alben</title><script>evil()</script></head><body><a href="/albums/42?uid=1">A</a></body></html>' };
    },
    async getAsset(url) {
      if (!url.startsWith('https://s.yupoo.com/')) throw new YupooError('Nur Yupoo-Gestaltung kann geladen werden.', 400);
      if (url.endsWith('.css')) return { buffer: Buffer.from('.a{background:url(../imgs/x.png)}'), type: 'text/css' };
      return { buffer: Buffer.from('<svg xmlns="http://www.w3.org/2000/svg"><script>alert(1)</script></svg>'), type: 'image/svg+xml' };
    },
    async getPhoto(url) {
      if (!url.startsWith('https://photo.yupoo.com/')) throw new YupooError('Nur Yupoo-Fotos können geladen werden.', 400);
      return { buffer: JPEG, type: 'jpg', mime: 'image/jpeg' };
    },
  };
  const app = createWebApp({ client, getWebPort: () => port, getAppOrigins: () => APP_ORIGINS });
  server = await new Promise((resolve) => { const s = app.listen(0, '127.0.0.1', () => resolve(s)); });
  port = server.address().port;
});

afterEach(async () => { await new Promise((resolve) => server.close(resolve)); });

const get = (url, extra = {}) => rawRequest(port, { url, host: `127.0.0.1:${port}`, ...extra });

describe('Server der Leinwand', () => {
  it('liefert die umgeschriebene Seite mit strenger CSP', async () => {
    const r = await get('/y/nordlicht/albums?tab=gallery');
    expect(r.status).toBe(200);
    expect(calls).toEqual(['https://nordlicht.x.yupoo.com/albums?tab=gallery']);
    expect(r.text).not.toContain('evil()');
    expect(r.text).toContain('href="/y/nordlicht/albums/42?uid=1"');
    const csp = r.headers['content-security-policy'];
    expect(csp).toContain("default-src 'none'");
    expect(csp).toMatch(/script-src 'sha256-[A-Za-z0-9+/=]+'/);
    expect(csp).toContain('frame-ancestors http://localhost:4320 http://127.0.0.1:4320');
    expect(r.headers['referrer-policy']).toBe('no-referrer');
  });

  it('nimmt nur gültige Seller-Namen an', async () => {
    expect((await get('/y/evil.example/x')).status).toBe(400);
    expect((await get('/y/..%2F..%2Fapi/x')).status).toBe(400);
    expect(calls).toHaveLength(0);
  });

  it('zeigt Fehler von Yupoo als Seite mit Status', async () => {
    const r = await get('/y/nordlicht/kaputt');
    expect(r.status).toBe(503);
    expect(r.text).toContain('Yupoo blockt gerade kurz');
  });

  it('lehnt fremde Hosts und schreibende Anfragen ab', async () => {
    expect((await get('/y/nordlicht/albums', { host: `evil.example:${port}` })).status).toBe(403);
    expect((await get('/y/nordlicht/albums', { method: 'POST', body: {} })).status).toBe(405);
  });

  it('liefert Yupoos Stylesheets umgeschrieben und Dateien nur in einer Sandbox', async () => {
    const css = await get(`/s?u=${encodeURIComponent('https://s.yupoo.com/website/4.0.0/styles/a.css')}`);
    expect(css.status).toBe(200);
    expect(css.headers['content-type']).toContain('text/css');
    expect(css.text).toContain(`/s?u=${encodeURIComponent('https://s.yupoo.com/website/4.0.0/imgs/x.png')}`);
    const svg = await get(`/s?u=${encodeURIComponent('https://s.yupoo.com/website/4.0.0/imgs/x.svg')}`);
    expect(svg.headers['content-security-policy']).toContain('sandbox');
    expect((await get(`/s?u=${encodeURIComponent('https://evil.example/a.css')}`)).status).toBe(400);
  });

  it('reicht nur Yupoo-Fotos durch, lange zwischenspeicherbar', async () => {
    expect((await get(`/img?u=${encodeURIComponent('https://evil.example/a/b/c.jpg')}`)).status).toBe(400);
    const r = await get(`/img?u=${encodeURIComponent('https://photo.yupoo.com/nordlicht/a1/medium.jpg')}`);
    expect(r.status).toBe(200);
    expect(r.headers['content-type']).toBe('image/jpeg');
    expect(r.headers['cache-control']).toContain('immutable');
    expect(r.buffer.equals(JPEG)).toBe(true);
  });
});
