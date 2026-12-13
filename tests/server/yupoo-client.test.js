import { describe, it, expect, afterEach } from 'vitest';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createYupooClient, YupooError } from '../../server/yupoo/client.js';
import { createDiskCache } from '../../server/yupoo/cache.js';

const tmpDirs = [];
const tmp = () => { const d = fs.mkdtempSync(path.join(os.tmpdir(), 'ma-client-')); tmpDirs.push(d); return d; };
// Caches schreiben im Hintergrund weiter. Erst darauf warten, dann löschen,
// sonst räumt das Aufräumen einen Ordner, in den gerade geschrieben wird.
const caches = [];
const disk = (opts) => { const c = createDiskCache(opts); caches.push(c); return c; };
afterEach(async () => {
  await Promise.all(caches.splice(0).map((c) => c.idle()));
  while (tmpDirs.length) fs.rmSync(tmpDirs.pop(), { recursive: true, force: true });
});

const JPEG = Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0, 0x10, 0x4a, 0x46]);

function fakeFetch(routes) {
  const calls = [];
  const impl = async (url, init) => {
    calls.push({ url: String(url), headers: init?.headers ?? {}, redirect: init?.redirect });
    const r = routes(String(url));
    const body = r.body ?? '';
    const buffer = Buffer.isBuffer(body) ? body : Buffer.from(body);
    return {
      ok: r.status >= 200 && r.status < 300,
      status: r.status,
      headers: new Headers(r.headers ?? { 'content-type': 'text/html; charset=utf-8' }),
      arrayBuffer: async () => buffer.buffer.slice(buffer.byteOffset, buffer.byteOffset + buffer.length),
    };
  };
  return { impl, calls };
}

const html = (s) => ({ status: 200, body: `<html><body>${s}</body></html>` });

describe('Yupoo-Seiten abrufen', () => {
  it('lehnt alles ab, was keine Seller-Seite ist, ohne Anfrage', async () => {
    const f = fakeFetch(() => html('x'));
    const client = createYupooClient({ fetchImpl: f.impl });
    for (const bad of ['https://evil.example/', 'https://nordlicht.x.yupoo.com.evil.example/', 'https://x.yupoo.com/login', 'https://help.x.yupoo.com/', 'https://nordlicht.x.yupoo.com:444/', 'https://a@nordlicht.x.yupoo.com/']) {
      await expect(client.getPage(bad)).rejects.toMatchObject({ status: 400 });
    }
    expect(f.calls).toHaveLength(0);
  });

  it('ruft mit Browser-Kennung ab und liefert HTML samt Adresse', async () => {
    const f = fakeFetch(() => html('Alben'));
    const page = await createYupooClient({ fetchImpl: f.impl }).getPage('https://nordlicht.x.yupoo.com/albums');
    expect(page).toEqual({ url: 'https://nordlicht.x.yupoo.com/albums', html: '<html><body>Alben</body></html>' });
    expect(f.calls[0].headers['User-Agent']).toMatch(/Mozilla/);
    expect(f.calls[0].redirect).toBe('manual');
  });

  it('folgt Weiterleitungen nur innerhalb von Yupoo-Sellern', async () => {
    const ok = fakeFetch((u) => (u.endsWith('/') ? { status: 302, headers: { location: '/albums' } } : html('Ziel')));
    expect((await createYupooClient({ fetchImpl: ok.impl }).getPage('https://nordlicht.x.yupoo.com/')).url).toBe('https://nordlicht.x.yupoo.com/albums');
    const bad = fakeFetch(() => ({ status: 302, headers: { location: 'http://127.0.0.1:4320/api/wardrobe' } }));
    await expect(createYupooClient({ fetchImpl: bad.impl }).getPage('https://nordlicht.x.yupoo.com/')).rejects.toBeInstanceOf(YupooError);
    expect(bad.calls).toHaveLength(1);
  });

  it('merkt sich Seiten eine Minute lang', async () => {
    let t = 1_000_000;
    const f = fakeFetch(() => html('x'));
    const client = createYupooClient({ fetchImpl: f.impl, now: () => t });
    await client.getPage('https://nordlicht.x.yupoo.com/albums');
    await client.getPage('https://nordlicht.x.yupoo.com/albums');
    expect(f.calls).toHaveLength(1);
    t += 61_000;
    await client.getPage('https://nordlicht.x.yupoo.com/albums');
    expect(f.calls).toHaveLength(2);
  });

  it('übersetzt Sperren und fehlende Seiten', async () => {
    const blocked = fakeFetch(() => ({ status: 567, body: 'block' }));
    await expect(createYupooClient({ fetchImpl: blocked.impl }).getPage('https://nordlicht.x.yupoo.com/albums')).rejects.toMatchObject({ status: 503 });
    const gone = fakeFetch(() => ({ status: 404, body: 'weg' }));
    await expect(createYupooClient({ fetchImpl: gone.impl }).getPage('https://nordlicht.x.yupoo.com/albums/1')).rejects.toMatchObject({ status: 404 });
  });
});

describe('Yupoo-Fotos abrufen', () => {
  it('holt Fotos mit Yupoo-Referer und prüft die ersten Bytes', async () => {
    const f = fakeFetch(() => ({ status: 200, body: JPEG, headers: { 'content-type': 'image/jpeg' } }));
    const photo = await createYupooClient({ fetchImpl: f.impl }).getPhoto('https://photo.yupoo.com/nordlicht/3f9a1c7d2b/medium.jpg');
    expect(photo.type).toBe('jpg');
    expect(photo.mime).toBe('image/jpeg');
    expect(f.calls[0].headers.Referer).toBe('https://x.yupoo.com/');
  });

  it('lehnt fremde Adressen und HTML statt Bild ab', async () => {
    const f = fakeFetch(() => ({ status: 200, body: '<html>Sperre</html>', headers: { 'content-type': 'text/html' } }));
    const client = createYupooClient({ fetchImpl: f.impl });
    await expect(client.getPhoto('https://evil.example/a/b/c.jpg')).rejects.toMatchObject({ status: 400 });
    await expect(client.getPhoto('https://photo.yupoo.com/nordlicht/3f9a1c7d2b/medium.jpg')).rejects.toMatchObject({ status: 503 });
  });
});

describe('Yupoos Gestaltung abrufen', () => {
  it('holt Stylesheets und Schriften nur von s.yupoo.com, mit Referer', async () => {
    const f = fakeFetch(() => ({ status: 200, body: '.a{color:red}', headers: { 'content-type': 'text/css; charset=utf-8' } }));
    const client = createYupooClient({ fetchImpl: f.impl });
    const asset = await client.getAsset('https://s.yupoo.com/website/4.0.0/styles/common.css?v=1');
    expect(asset.type).toBe('text/css');
    expect(asset.buffer.toString()).toBe('.a{color:red}');
    expect(f.calls[0].headers.Referer).toBe('https://x.yupoo.com/');
    await expect(client.getAsset('https://evil.example/a.css')).rejects.toMatchObject({ status: 400 });
    await expect(client.getAsset('https://s.yupoo.com.evil.example/a.css')).rejects.toMatchObject({ status: 400 });
  });

  it('lehnt unerwartete Dateitypen ab', async () => {
    const f = fakeFetch(() => ({ status: 200, body: '<html></html>', headers: { 'content-type': 'text/html' } }));
    await expect(createYupooClient({ fetchImpl: f.impl }).getAsset('https://s.yupoo.com/a.css')).rejects.toMatchObject({ status: 502 });
  });
});

describe('Schneller laden', () => {
  const PHOTO = 'https://photo.yupoo.com/nordlicht/3f9a1c7d2b/medium.jpg';
  const jpeg = () => ({ status: 200, body: JPEG, headers: { 'content-type': 'image/jpeg' } });

  it('liefert ein Foto beim zweiten Mal von der Platte, auch nach einem Neustart', async () => {
    const dir = tmp();
    const f = fakeFetch(jpeg);
    const first = disk({ dir });
    await createYupooClient({ fetchImpl: f.impl, diskCache: first }).getPhoto(PHOTO);
    await first.idle();
    const again = await createYupooClient({ fetchImpl: f.impl, diskCache: disk({ dir }) }).getPhoto(PHOTO);
    expect(f.calls).toHaveLength(1);
    expect(again.mime).toBe('image/jpeg');
    expect(Buffer.compare(again.buffer, JPEG)).toBe(0);
  });

  it('fragt bei gleichzeitigen Anfragen nach demselben Foto nur einmal', async () => {
    const f = fakeFetch(jpeg);
    const client = createYupooClient({ fetchImpl: f.impl });
    const [a, b] = await Promise.all([client.getPhoto(PHOTO), client.getPhoto(PHOTO)]);
    expect(f.calls).toHaveLength(1);
    expect(a.mime).toBe(b.mime);
  });

  it('speichert keine Sperrseite als Foto', async () => {
    const dir = tmp();
    const cache = disk({ dir });
    const blocked = fakeFetch(() => ({ status: 200, body: '<html>Sperre</html>', headers: { 'content-type': 'text/html' } }));
    await expect(createYupooClient({ fetchImpl: blocked.impl, diskCache: cache }).getPhoto(PHOTO)).rejects.toMatchObject({ status: 503 });
    await cache.idle();
    expect(fs.readdirSync(dir, { recursive: true }).filter((f) => fs.statSync(path.join(dir, String(f))).isFile())).toEqual([]);
  });

  it('nimmt von der Platte nur, was wirklich ein Bild ist', async () => {
    const dir = tmp();
    const seed = disk({ dir });
    await seed.set(PHOTO, { type: 'image/jpeg', buffer: Buffer.from('<html>kein Bild</html>') });
    await seed.idle();
    const ok = fakeFetch(jpeg);
    const photo = await createYupooClient({ fetchImpl: ok.impl, diskCache: disk({ dir }) }).getPhoto(PHOTO);
    expect(ok.calls).toHaveLength(1);
    expect(photo.mime).toBe('image/jpeg');
  });

  it('teilt einen Fehlschlag mit allen Wartenden und fragt danach neu', async () => {
    let fail = true;
    const f = fakeFetch(() => (fail ? { status: 503, body: 'weg' } : jpeg()));
    const client = createYupooClient({ fetchImpl: f.impl });
    const both = await Promise.allSettled([client.getPhoto(PHOTO), client.getPhoto(PHOTO)]);
    expect(both.map((r) => r.status)).toEqual(['rejected', 'rejected']);
    expect(f.calls).toHaveLength(1);
    fail = false;
    expect((await client.getPhoto(PHOTO)).mime).toBe('image/jpeg');
    expect(f.calls).toHaveLength(2);
  });

  it('merkt sich Albumseiten zehn Minuten, Listen weiter eine Minute', async () => {
    let t = 1_000_000;
    const f = fakeFetch(() => html('x'));
    const client = createYupooClient({ fetchImpl: f.impl, now: () => t });
    await client.getPage('https://nordlicht.x.yupoo.com/albums/812345670?uid=1');
    await client.getPage('https://nordlicht.x.yupoo.com/albums');
    t += 5 * 60_000;
    await client.getPage('https://nordlicht.x.yupoo.com/albums/812345670?uid=1');
    await client.getPage('https://nordlicht.x.yupoo.com/albums');
    expect(f.calls.map((c) => c.url)).toEqual([
      'https://nordlicht.x.yupoo.com/albums/812345670?uid=1',
      'https://nordlicht.x.yupoo.com/albums',
      'https://nordlicht.x.yupoo.com/albums',
    ]);
    t += 6 * 60_000;
    await client.getPage('https://nordlicht.x.yupoo.com/albums/812345670?uid=1');
    expect(f.calls.at(-1).url).toBe('https://nordlicht.x.yupoo.com/albums/812345670?uid=1');
    expect(f.calls).toHaveLength(4);
  });

  it('hängt sich nicht an einen alten, hängenden Seitenabruf', async () => {
    let t = 1_000_000;
    let release;
    let n = 0;
    const impl = async () => {
      n += 1;
      const mine = n;
      if (mine === 1) await new Promise((r) => { release = r; });
      return { ok: true, status: 200, headers: new Headers({ 'content-type': 'text/html' }), arrayBuffer: async () => new TextEncoder().encode(`<html>${mine}</html>`).buffer };
    };
    const client = createYupooClient({ fetchImpl: impl, now: () => t });
    const first = client.getPage('https://nordlicht.x.yupoo.com/albums');
    await new Promise((r) => setTimeout(r, 0));
    const joined = client.getPage('https://nordlicht.x.yupoo.com/albums');
    t += 5_000;
    const fresh = await client.getPage('https://nordlicht.x.yupoo.com/albums');
    expect(fresh.html).toContain('2');
    release();
    expect((await first).html).toContain('1');
    expect((await joined).html).toContain('1');
  });

  it('holt Yupoos Gestaltung nach einem Neustart von der Platte', async () => {
    const dir = tmp();
    const f = fakeFetch(() => ({ status: 200, body: '.a{color:red}', headers: { 'content-type': 'text/css; charset=utf-8' } }));
    const first = disk({ dir });
    await createYupooClient({ fetchImpl: f.impl, diskCache: first }).getAsset('https://s.yupoo.com/website/a.css');
    await first.idle();
    const again = await createYupooClient({ fetchImpl: f.impl, diskCache: disk({ dir }) }).getAsset('https://s.yupoo.com/website/a.css');
    expect(f.calls).toHaveLength(1);
    expect(again).toMatchObject({ type: 'text/css' });
    expect(again.buffer.toString()).toBe('.a{color:red}');
  });
});
